import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookingSeats, reviews, watchlist } from '../src/db/schema.js';
import { indianDate, indianDayRange } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
beforeEach(reset);
afterAll(() => pool.end());

const titles = async (query = '') => (await request(app).get(`/api/movies${query}`).expect(200)).body.items.map((movie) => movie.title);

test('hidden movies never appear in lists, filters or details', async () => {
  const hidden = await make.movie({ title: 'Hidden', genres: ['Secret'], language: 'xx', isActive: false });
  await make.movie({ title: 'Shown', genres: ['Drama'] });
  expect(await titles()).toEqual(['Shown']);
  expect((await request(app).get('/api/movies/filters')).body).toEqual({ genres: ['Drama'], languages: ['en'], years: [2026], subtitles: [], cities: [] });
  const { body } = await request(app).get(`/api/movies/${hidden.id}`).expect(404);
  expect(body.error.code).toBe('MOVIE_NOT_FOUND');
});

test('search ignores case and treats wildcard characters literally', async () => {
  await make.movie({ title: '100% Love' });
  await make.movie({ title: 'Night Train' });
  await make.movie({ title: 'Back\\slash_1' });
  expect(await titles('?q=night')).toEqual(['Night Train']);
  expect(await titles('?q=%25')).toEqual(['100% Love']);
  expect(await titles('?q=_')).toEqual(['Back\\slash_1']);
  expect(await titles('?q=%5C')).toEqual(['Back\\slash_1']);
  expect(await titles("?q=' or 1=1 --")).toEqual([]);
});

test('genre and language filters combine', async () => {
  await make.movie({ title: 'A', genres: ['Drama', 'Crime'], language: 'hi' });
  await make.movie({ title: 'B', genres: ['Drama'], language: 'en' });
  expect(await titles('?genre=Drama&sort=title')).toEqual(['A', 'B']);
  expect(await titles('?genre=Drama&language=hi')).toEqual(['A']);
});

test('sections follow showtimes, release dates and the featured choice', async () => {
  const screen = await make.screen(await make.cinema());
  const closed = await make.screen(await make.cinema({ isActive: false }));
  const playing = await make.movie({ title: 'Playing', isFeatured: true });
  await make.show(playing, screen, inHours(5));
  await make.show(playing, screen, inHours(9));
  await make.show(await make.movie({ title: 'Finished' }), screen, inHours(-5));
  await make.show(await make.movie({ title: 'Closed cinema' }), closed);
  await make.movie({ title: 'Tomorrow', releaseDate: indianDate(inHours(24)) });
  await make.movie({ title: 'Today', releaseDate: indianDate() });

  expect(await titles('?section=now-showing')).toEqual(['Playing']);
  expect(await titles('?section=upcoming')).toEqual(['Tomorrow']);
  expect(await titles('?section=featured')).toEqual(['Playing']);
});

test('pages cover every movie once even when popularity ties', async () => {
  for (let i = 0; i < 7; i++) await make.movie({ title: `Movie ${i}` });
  const pages = await Promise.all([1, 2, 3].map((page) => request(app).get(`/api/movies?limit=3&page=${page}`)));
  expect(pages[0].body).toMatchObject({ page: 1, pages: 3, total: 7 });
  expect(new Set(pages.flatMap(({ body }) => body.items.map((movie) => movie.id))).size).toBe(7);
});

test('details include the cast', async () => {
  const cast = [{ name: 'A. Actor', character: 'Driver', imageUrl: null }];
  const movie = await make.movie({ cast });
  const { body } = await request(app).get(`/api/movies/${movie.id}`).expect(200);
  expect(body).toMatchObject({ id: movie.id, cast, runtime: 120 });
  expect(body).not.toHaveProperty('isActive');
});

test('details name the next show that can still be booked, or none', async () => {
  const movie = await make.movie();
  const nextShow = async () => (await request(app).get(`/api/movies/${movie.id}`).expect(200)).body.nextShow;
  const screen = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  await make.show(movie, screen, inHours(-1));
  await make.show(movie, screen, inHours(4), { cancelledAt: new Date() });
  await make.show(await make.movie(), screen, inHours(7));
  expect(await nextShow()).toBeNull();
  await make.show(movie, screen, inHours(30));
  const next = await make.show(movie, screen, inHours(20));
  expect(await nextShow()).toEqual({ id: next.id, startsAt: next.startsAt.toISOString(), cinema: 'Palace', city: 'Puri' });
});

test.each(['?page=0', '?limit=500', '?sort=price', '?q=a&q=b', '?unknown=1', '/not-an-id'])('invalid request %s is rejected', async (path) => {
  const { body } = await request(app).get(`/api/movies${path}`).expect(400);
  expect(body.error.code).toBe('VALIDATION_FAILED');
});

test('similar films share a genre: closest match first, then language and popularity', async () => {
  const film = await make.movie({ genres: ['Drama', 'Thriller'], language: 'hi' });
  await make.movie({ title: 'Popular', genres: ['Drama'], language: 'en', popularity: 90 });
  await make.movie({ title: 'Same language', genres: ['Drama'], language: 'hi', popularity: 1 });
  await make.movie({ title: 'Both genres', genres: ['Comedy', 'Thriller', 'Drama'], language: 'en' });
  await make.movie({ title: 'Unrelated', genres: ['Comedy'], language: 'hi' });
  await make.movie({ title: 'Hidden', genres: ['Drama', 'Thriller'], language: 'hi', isActive: false });
  const similar = async (movie) => (await request(app).get(`/api/movies/${movie.id}/similar`).expect(200)).body.items.map((item) => item.title);
  expect(await similar(film)).toEqual(['Both genres', 'Same language', 'Popular']);

  for (let number = 1; number <= 4; number += 1) await make.movie({ title: `More ${number}`, genres: ['Thriller'] });
  expect(await similar(film)).toHaveLength(5);
  expect(await similar(await make.movie({ genres: [] }))).toEqual([]);
  await request(app).get('/api/movies/6a8c1f0e-1111-4111-8111-111111111111/similar').expect(404);
});

test('best sellers count only paid tickets of the last 7 days for films still showing', async () => {
  const screen = await make.screen(await make.cinema());
  const seats = await make.seats(screen, [1, 2, 3].map((number) => ({ row: 'A', number })));
  const user = await make.user();
  let hour = 5;
  const sell = async (title, tickets, values, startsAt = inHours((hour += 3))) => {
    const show = await make.show(await make.movie({ title, popularity: 100 - tickets }), screen, startsAt);
    const booking = await make.booking(user, show, { status: 'confirmed', confirmedAt: new Date(), ...values });
    await db.insert(bookingSeats).values(seats.slice(0, tickets).map((seat) => ({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 20000 })));
  };
  await sell('One ticket', 1);
  await sell('Two tickets', 2);
  await sell('Cancelled', 3, { status: 'cancelled' });
  await sell('Unpaid', 3, { status: 'pending', confirmedAt: null });
  await sell('Last week', 3, { confirmedAt: inHours(-24 * 8) });
  await sell('No longer showing', 3, {}, inHours(-5));
  expect(await titles('?section=best-sellers')).toEqual(['Two tickets', 'One ticket']);
  expect(await titles('?section=best-sellers&sort=title')).toEqual(['One ticket', 'Two tickets']);
});

test('films can be found by the Indian day they are showing', async () => {
  const screen = await make.screen(await make.cinema());
  const date = indianDate(inHours(72));
  const { start, end } = indianDayRange(date);
  await make.show(await make.movie({ title: 'First minute', genres: ['Drama'] }), screen, start);
  await make.show(await make.movie({ title: 'Last minute' }), screen, new Date(end.getTime() - 60_000));
  await make.show(await make.movie({ title: 'Day before' }), screen, new Date(start.getTime() - 3 * 3_600_000));
  await make.show(await make.movie({ title: 'Cancelled' }), screen, new Date(start.getTime() + 6 * 3_600_000), { cancelledAt: new Date() });
  await make.show(await make.movie({ title: 'Already begun' }), screen, inHours(-1));
  expect(await titles(`?date=${date}&sort=title`)).toEqual(['First minute', 'Last minute']);
  expect(await titles(`?date=${date}&genre=Drama`)).toEqual(['First minute']);
  expect(await titles(`?date=${indianDate(inHours(-1))}`)).not.toContain('Already begun');
  await request(app).get('/api/movies?date=tomorrow').expect(400);
});

test('films are found by actor, from the search box or by exact name', async () => {
  const cast = (...names) => names.map((name) => ({ name, character: 'Himself', imageUrl: null }));
  await make.movie({ title: 'Ashes', popularity: 3, cast: [] });
  await make.movie({ title: 'Trains', popularity: 2, cast: cast("Asha O'Rao", 'Vikram Das') });
  await make.movie({ title: 'Roads', popularity: 1, cast: cast('Asha') });
  await make.movie({ title: 'Hidden', cast: cast('Asha'), isActive: false });
  const titles = async (query) => (await request(app).get('/api/movies').query(query).expect(200)).body.items.map((movie) => movie.title);
  expect(await titles({ q: 'asha' })).toEqual(['Trains', 'Roads']);
  expect(await titles({ q: 'ash' })).toEqual(['Ashes', 'Trains', 'Roads']);
  // Roles are not names, and signs in the text have no special meaning.
  expect(await titles({ q: 'Himself' })).toEqual([]);
  expect(await titles({ q: '%' })).toEqual([]);
  expect(await titles({ person: 'Asha' })).toEqual(['Roads']);
  expect(await titles({ person: "Asha O'Rao" })).toEqual(['Trains']);
});

test('films suitable for an age follow the marks of the film board', async () => {
  for (const certificate of ['U', 'UA', 'UA 7+', 'UA 13+', 'UA 16+', 'A', null]) await make.movie({ title: certificate ?? 'Unknown', certificate });
  await make.movie({ title: 'Hidden', certificate: 'U', isActive: false });
  expect(await titles('?age=all')).toEqual(['U']);
  expect(await titles('?age=7&sort=title')).toEqual(['U', 'UA 7+']);
  expect((await titles('?age=13')).sort()).toEqual(['U', 'UA', 'UA 13+', 'UA 7+']);
  expect((await titles('?age=16')).sort()).toEqual(['U', 'UA', 'UA 13+', 'UA 16+', 'UA 7+']);
  expect(await titles()).toHaveLength(7);
  await request(app).get('/api/movies?age=5').expect(400);
});

test('films are found by length, also together with another filter', async () => {
  for (const runtime of [90, 91, 120, 121]) await make.movie({ title: String(runtime), runtime, language: runtime === 90 ? 'hi' : 'en' });
  expect((await titles('?length=90')).sort()).toEqual(['90']);
  expect((await titles('?length=120')).sort()).toEqual(['120', '90', '91']);
  expect((await titles('?length=120&language=en')).sort()).toEqual(['120', '91']);
  expect(await titles('?length=long')).toEqual(['121']);
  await request(app).get('/api/movies?length=5').expect(400);
});

test('the best rated films come first, and those without a rating last', async () => {
  for (const [title, rating] of [['Unknown', null], ['Good', 7.5], ['Best', 9.1], ['Bad', 2]]) await make.movie({ title, rating });
  expect(await titles('?sort=rating')).toEqual(['Best', 'Good', 'Bad', 'Unknown']);
});

test('films are found by the city they are showing in, also on a chosen day', async () => {
  const cuttack = await make.screen(await make.cinema({ city: 'Cuttack' }));
  const puri = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  await make.cinema({ name: 'Shut', city: 'Delhi', isActive: false });
  await make.show(await make.movie({ title: 'Near' }), cuttack, inHours(5));
  await make.show(await make.movie({ title: 'Far' }), puri, inHours(5));
  await make.show(await make.movie({ title: 'Over' }), cuttack, inHours(-5));
  expect((await request(app).get('/api/movies/filters')).body.cities).toEqual(['Cuttack', 'Puri']);
  expect(await titles('?city=Cuttack')).toEqual(['Near']);
  expect(await titles(`?city=Cuttack&date=${indianDate(inHours(5))}`)).toEqual(['Near']);
  expect(await titles(`?city=Cuttack&date=${indianDate(inHours(72))}`)).toEqual([]);
  expect(await titles('?city=Delhi')).toEqual([]);
  expect((await titles('?city=')).length).toBe(3);
});

test('films are found by format, in one show together with the city and day', async () => {
  const cuttack = await make.screen(await make.cinema({ city: 'Cuttack' }));
  const puri = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  const big = await make.movie({ title: 'Big' });
  await make.show(big, cuttack, inHours(5), { format: 'IMAX 3D' });
  await make.show(big, puri, inHours(5), { format: '2D' });
  await make.show(await make.movie({ title: 'Plain' }), cuttack, inHours(10));
  await make.show(await make.movie({ title: 'Called off' }), puri, inHours(10), { format: 'IMAX 3D', cancelledAt: new Date() });
  const found = (query) => titles(`?${new URLSearchParams(query)}`);
  expect(await found({ format: 'IMAX 3D' })).toEqual(['Big']);
  expect(await found({ format: 'IMAX 3D', city: 'Cuttack', date: indianDate(inHours(5)) })).toEqual(['Big']);
  // Shown in Puri and in this format, but not both at once.
  expect(await found({ format: 'IMAX 3D', city: 'Puri' })).toEqual([]);
  await request(app).get('/api/movies?format=4D').expect(400);
});

test('films can be sorted by length, also with other filters', async () => {
  for (const [title, runtime, language] of [['Long', 180, 'hi'], ['Same B', 95, 'hi'], ['Same A', 95, 'hi'], ['Short', 60, 'en']]) await make.movie({ title, runtime, language });
  expect(await titles('?sort=shortest')).toEqual(['Short', 'Same A', 'Same B', 'Long']);
  expect(await titles('?sort=shortest&language=hi')).toEqual(['Same A', 'Same B', 'Long']);
});

test('last chance has the films whose last showtime that can be booked is within three days', async () => {
  const screen = await make.screen(await make.cinema());
  const closed = await make.screen(await make.cinema({ isActive: false }));
  const film = async (title, ...times) => {
    const movie = await make.movie({ title });
    for (const [hours, values, where = screen] of times) await make.show(movie, where, inHours(hours), values);
  };
  await film('Ends soon', [5], [68]);
  await film('Goes on', [10], [73]);
  await film('Later cancelled', [15], [80, { cancelledAt: new Date() }]);
  await film('Later elsewhere', [20], [80, {}, closed]);
  await film('Already over', [-5]);
  await film('Never shown');
  expect(await titles('?section=last-chance&sort=title')).toEqual(['Ends soon', 'Later cancelled', 'Later elsewhere']);
});

test('films are sorted by the reviews written here, and those without one come last', async () => {
  const people = [];
  for (let index = 0; index < 3; index++) people.push(await make.user());
  for (const [title, ratings] of [['No review', []], ['Weak', [2, 3]], ['Loved once', [5]], ['Loved twice', [5, 5]], ['Mixed', [5, 5, 3]]]) {
    const { id: movieId } = await make.movie({ title, rating: title === 'No review' ? 9.9 : 1 });
    for (const [index, rating] of ratings.entries()) await db.insert(reviews).values({ movieId, userId: people[index].id, rating });
  }
  expect(await titles('?sort=viewers')).toEqual(['Loved twice', 'Loved once', 'Mixed', 'Weak', 'No review']);
});

test('films are found by a minimum rating, which leaves out those without one', async () => {
  for (const [title, rating] of [['Unknown', null], ['Good', 7], ['Almost', 6.99], ['Best', 9.1]]) await make.movie({ title, rating });
  expect((await titles('?rated=7')).sort()).toEqual(['Best', 'Good']);
  expect(await titles('?rated=8')).toEqual(['Best']);
  await request(app).get('/api/movies?rated=11').expect(400);
});

test('a customer can leave out the films they have seen with a paid ticket', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const screen = await make.screen(await make.cinema());
  const visit = async (title, user, hours, values) => make.booking(user, await make.show(await make.movie({ title }), screen, inHours(hours)), values);
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  await visit('Seen', asha, -5, paid);
  await visit('Still to come', asha, 5, paid);
  await visit('Not paid', asha, -10, { status: 'expired' });
  await visit('Seen by Ravi', ravi, -15, paid);
  const { body } = await request(app).get('/api/movies?unseen=true&sort=title').set(as('asha')).expect(200);
  expect(body.items.map((item) => item.title)).toEqual(['Not paid', 'Seen by Ravi', 'Still to come']);
  expect(body.total).toBe(3);
  await request(app).get('/api/movies?unseen=true').expect(401);
});

test('films can begin with those on the most watchlists, without saying how many or whose', async () => {
  const people = [await make.user(), await make.user()];
  for (const [title, wanted, popularity] of [['Popular elsewhere', 0, 9], ['Wanted by one', 1, 1], ['Wanted by both', 2, 1], ['Unknown', 0, 1]]) {
    const { id: movieId } = await make.movie({ title, popularity });
    for (const user of people.slice(0, wanted)) await db.insert(watchlist).values({ userId: user.id, movieId });
  }
  expect(await titles('?sort=wanted')).toEqual(['Wanted by both', 'Wanted by one', 'Popular elsewhere', 'Unknown']);
  expect(Object.keys((await request(app).get('/api/movies?sort=wanted')).body.items[0]).filter((name) => /saved|wanted|user/i.test(name))).toEqual([]);
});

test('films are narrowed to the year they came out, with its first and last day', async () => {
  for (const [title, releaseDate, isActive] of [['Old', '2024-12-31', true], ['First day', '2025-01-01', true], ['Last day', '2025-12-31', true], ['New', '2026-01-01', true], ['Hidden', '1999-05-05', false]]) await make.movie({ title, releaseDate, isActive });
  expect(await titles('?year=2025&sort=title')).toEqual(['First day', 'Last day']);
  expect(await titles('?year=1999')).toEqual([]);
  expect((await request(app).get('/api/movies/filters')).body.years).toEqual([2026, 2025, 2024]);
  await request(app).get('/api/movies?year=last').expect(400);
});

test('films are narrowed to cinemas with a facility, together with the city', async () => {
  const near = await make.screen(await make.cinema({ city: 'Cuttack', facilities: ['lift', 'wheelchair'] }));
  const far = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri', facilities: ['wheelchair'] }));
  const plain = await make.screen(await make.cinema({ name: 'Galaxy', city: 'Cuttack' }));
  await make.show(await make.movie({ title: 'Near' }), near, inHours(5));
  await make.show(await make.movie({ title: 'Far' }), far, inHours(5));
  await make.show(await make.movie({ title: 'Plain' }), plain, inHours(5));
  await make.show(await make.movie({ title: 'Called off' }), near, inHours(20), { cancelledAt: new Date() });
  expect(await titles('?facility=wheelchair&sort=title')).toEqual(['Far', 'Near']);
  expect(await titles('?facility=wheelchair&city=Cuttack')).toEqual(['Near']);
  expect(await titles('?facility=parking')).toEqual([]);
  await request(app).get('/api/movies?facility=pool').expect(400);
});

test('films are narrowed to those with a trailer', async () => {
  await make.movie({ title: 'With', trailerUrl: 'https://www.youtube.com/watch?v=abc', genres: ['Drama'] });
  await make.movie({ title: 'Also with', trailerUrl: 'https://www.youtube.com/watch?v=def', genres: ['Comedy'] });
  await make.movie({ title: 'Without', genres: ['Drama'] });
  expect(await titles('?trailer=true&sort=title')).toEqual(['Also with', 'With']);
  expect(await titles('?trailer=true&genre=Drama')).toEqual(['With']);
  await request(app).get('/api/movies?trailer=no').expect(400);
});

test('films are narrowed to subtitles, offered only from shows that can be booked', async () => {
  const cuttack = await make.screen(await make.cinema({ city: 'Cuttack' }));
  const puri = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  await make.show(await make.movie({ title: 'Near' }), cuttack, inHours(5), { subtitles: 'en' });
  await make.show(await make.movie({ title: 'Far' }), puri, inHours(5), { subtitles: 'en' });
  await make.show(await make.movie({ title: 'Plain' }), cuttack, inHours(10));
  await make.show(await make.movie({ title: 'Over' }), cuttack, inHours(-5), { subtitles: 'fr' });
  await make.show(await make.movie({ title: 'Called off' }), cuttack, inHours(20), { subtitles: 'ta', cancelledAt: new Date() });
  await make.show(await make.movie({ title: 'Hidden', isActive: false }), cuttack, inHours(30), { subtitles: 'bn' });
  expect((await request(app).get('/api/movies/filters')).body.subtitles).toEqual(['en']);
  expect(await titles('?subtitles=en&sort=title')).toEqual(['Far', 'Near']);
  expect(await titles('?subtitles=en&city=Cuttack')).toEqual(['Near']);
  expect(await titles('?subtitles=ta')).toEqual([]);
});

test('films can begin with the longest, and equal ones go by title', async () => {
  for (const [title, runtime] of [['Short', 80], ['Zebra', 170], ['Apple', 170], ['Middle', 120]]) await make.movie({ title, runtime });
  expect(await titles('?sort=longest')).toEqual(['Apple', 'Zebra', 'Middle', 'Short']);
});
