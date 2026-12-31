import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { promoCodes, reviews, reviewVotes } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());
beforeEach(reset);

const paid = { status: 'confirmed', confirmedAt: new Date() };
const films = async (customer, query = '') => (await request(app).get(`/api/me/films${query}`).set(as(customer)).expect(200)).body;

test('only paid shows that have begun count, and one show counts once', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const ravi = await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const train = await make.movie({ title: 'Night Train', runtime: 100 });
  const reel = await make.movie({ title: 'Last Reel', runtime: 90, isActive: false });
  const early = await make.show(train, screen, inHours(-50));
  const late = await make.show(train, screen, inHours(-10));
  const other = await make.show(reel, screen, inHours(-30));
  const future = await make.show(await make.movie({ title: 'Tomorrow' }), screen, inHours(5));
  for (const show of [early, early, late, other, future]) await make.booking(asha, show, paid);
  await make.booking(ravi, other, { status: 'cancelled' });
  await make.booking(ravi, other, { status: 'expired' });
  await db.insert(reviews).values([
    { movieId: train.id, userId: asha.id, rating: 4, text: 'So quiet' },
    { movieId: reel.id, userId: ravi.id, rating: 1, text: 'Not for Asha to see here' },
  ]);

  const { items, total, minutes } = await films('asha');
  expect(items).toEqual([
    { id: train.id, title: 'Night Train', posterUrl: null, isActive: true, canBook: false, visits: 2, lastSeen: late.startsAt.toISOString(), lastCinema: 'Regal, Bhubaneswar', myRating: 4, myReview: 'So quiet', reply: null, helpful: 0 },
    { id: reel.id, title: 'Last Reel', posterUrl: null, isActive: false, canBook: false, visits: 1, lastSeen: other.startsAt.toISOString(), lastCinema: 'Regal, Bhubaneswar', myRating: null, myReview: null, reply: null, helpful: 0 },
  ]);
  expect([total, minutes]).toEqual([2, 290]);
  expect(await films('ravi')).toEqual({ items: [], page: 1, pages: 0, total: 0, minutes: 0, spent: 0, saved: 0 });
  await request(app).get('/api/me/films').expect(401);
});

test('films the customer can still rate are listed apart', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const ravi = await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const rated = await make.movie({ title: 'Rated' });
  const open = await make.movie({ title: 'Open', runtime: 80 });
  const gone = await make.movie({ title: 'Gone', isActive: false });
  for (const [index, movie] of [rated, open, gone].entries()) await make.booking(asha, await make.show(movie, screen, inHours(-10 * (index + 1))), paid);
  await db.insert(reviews).values([
    { movieId: rated.id, userId: asha.id, rating: 4 },
    // Someone else's review changes nothing.
    { movieId: open.id, userId: ravi.id, rating: 1 },
  ]);
  const { items, total, minutes } = await films('asha', '?show=unrated');
  expect(items.map((film) => film.title)).toEqual(['Open']);
  expect([total, minutes]).toEqual([1, 80]);
  expect((await films('asha')).total).toBe(3);
  await request(app).get('/api/me/films?show=all').set(as('asha')).expect(400);
});

test('the films the customer rated best can come first, those without a rating last', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const ravi = await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const ratings = { Fine: 3, Unrated: null, Best: 5, 'Also fine': 3 };
  for (const [index, [title, rating]] of Object.entries(ratings).entries()) {
    const movie = await make.movie({ title });
    await make.booking(asha, await make.show(movie, screen, inHours(-10 * (index + 1))), paid);
    if (rating) await db.insert(reviews).values({ movieId: movie.id, userId: asha.id, rating });
    // What someone else thinks changes nothing.
    else await db.insert(reviews).values({ movieId: movie.id, userId: ravi.id, rating: 5 });
  }
  expect((await films('asha', '?sort=rating')).items.map((film) => film.title)).toEqual(['Best', 'Fine', 'Also fine', 'Unrated']);
  expect((await films('asha')).items.map((film) => film.title)).toEqual(Object.keys(ratings));
  await request(app).get('/api/me/films?sort=title').set(as('asha')).expect(400);
});

test('the films can be searched by title, also those without a rating', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  for (const [index, title] of ['Night Train', 'Last Reel', 'Midnight 100%'].entries()) {
    const movie = await make.movie({ title, runtime: 100 });
    await make.booking(asha, await make.show(movie, screen, inHours(-10 * (index + 1))), paid);
    if (index === 0) await db.insert(reviews).values({ movieId: movie.id, userId: asha.id, rating: 4 });
  }
  const found = async (query) => {
    const { items, total, minutes } = await films('asha', `?${new URLSearchParams(query)}`);
    expect([total, minutes]).toEqual([items.length, items.length * 100]);
    return items.map((film) => film.title);
  };
  expect(await found({ q: ' NIGHT ' })).toEqual(['Night Train', 'Midnight 100%']);
  expect(await found({ q: 'night', show: 'unrated' })).toEqual(['Midnight 100%']);
  expect(await found({ q: '%' })).toEqual(['Midnight 100%']);
  expect(await found({ q: 'moon' })).toEqual([]);
});

test('the genre and cinema chosen most come from paid shows that have begun, from the second time on', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const habits = async () => {
    const { genre, cinema } = (await request(app).get('/api/me/habits').set(as('asha')).expect(200)).body;
    return { genre, cinema };
  };
  const regal = await make.screen(await make.cinema({ name: 'Regal', city: 'Cuttack' }));
  const palace = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  const train = await make.movie({ genres: ['Drama', 'Thriller'] });
  const reel = await make.movie({ genres: ['Comedy', 'Drama'] });
  expect(await habits()).toEqual({ genre: null, cinema: null });
  const first = await make.show(train, regal, inHours(-50));
  // Two bookings for one show are one visit.
  for (let count = 0; count < 2; count++) await make.booking(asha, first, paid);
  await make.booking(asha, await make.show(reel, palace, inHours(5)), paid);
  await make.booking(asha, await make.show(reel, regal, inHours(-20)), { status: 'cancelled' });
  expect(await habits()).toEqual({ genre: null, cinema: null });
  // The same film again is another visit, but not another film.
  await make.booking(asha, await make.show(train, palace, inHours(-40)), paid);
  await make.booking(asha, await make.show(train, palace, inHours(-30)), paid);
  expect(await habits()).toEqual({ genre: null, cinema: 'Palace, Puri' });
  await make.booking(asha, await make.show(reel, regal, inHours(-10)), paid);
  // Both cinemas were visited twice, and Regal is the latest.
  expect(await habits()).toEqual({ genre: 'Drama', cinema: 'Regal, Cuttack' });
  await request(app).get('/api/me/habits').expect(401);
});

test('films are listed by the year they were seen in, by the calendar of India', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const ravi = await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const see = async (customer, title, time) => make.booking(customer, await make.show(await make.movie({ title, runtime: 100 }), screen, new Date(time)), paid);
  await see(asha, 'Old', '2024-06-01T12:00:00Z');
  // In India, a quarter to midnight on 31 December, a quarter past midnight on 1 January and a quarter past three on 1 January.
  await see(asha, 'Last of the year', '2024-12-31T18:15:00Z');
  await see(ravi, 'First of the year', '2025-12-31T18:45:00Z');
  await see(asha, 'New Year', '2024-12-31T21:45:00Z');
  const inYear = async (year) => {
    const { items, total, minutes } = await films('asha', `?year=${year}`);
    expect([total, minutes]).toEqual([items.length, items.length * 100]);
    return items.map((film) => film.title);
  };
  expect(await inYear(2024)).toEqual(['Last of the year', 'Old']);
  expect(await inYear(2025)).toEqual(['New Year']);
  expect(await inYear(2023)).toEqual([]);
  const years = async (customer) => (await request(app).get('/api/me/habits').set(as(customer)).expect(200)).body.years;
  expect(await years('asha')).toEqual(['2025', '2024']);
  // Already 2026 in India, although still 2025 in London.
  expect(await years('ravi')).toEqual(['2026']);
  for (const year of ['1999', '2024.5', 'last']) await request(app).get(`/api/me/films?year=${year}`).set(as('asha')).expect(400);
});

test('films seen most often come first, and two bookings for one show are one visit', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  const [once, twice] = [await make.movie({ title: 'Once' }), await make.movie({ title: 'Twice' })];
  const latest = await make.show(once, screen, inHours(-5));
  for (let count = 0; count < 3; count++) await make.booking(asha, latest, paid);
  for (const hours of [-20, -40]) await make.booking(asha, await make.show(twice, screen, inHours(hours)), paid);
  const seen = async (query) => (await films('asha', query)).items.map(({ title, visits }) => [title, visits]);
  expect(await seen('')).toEqual([['Once', 1], ['Twice', 2]]);
  expect(await seen('?sort=visits')).toEqual([['Twice', 2], ['Once', 1]]);
});

test('a film leads to others that at least two of its viewers have seen, the most seen first', async () => {
  const people = [];
  for (const clerkId of ['asha', 'ravi', 'mira', 'kiran']) people.push(await make.user({ clerkId }));
  const [asha, ravi, mira, kiran] = people;
  const screen = await make.screen(await make.cinema());
  let hours = 0;
  const shown = async (title, viewers, { values, booking = paid, startsAt } = {}) => {
    const movie = await make.movie({ title, ...values });
    const show = await make.show(movie, screen, startsAt ?? inHours((hours -= 5)));
    for (const viewer of viewers) await make.booking(viewer, show, booking);
    return movie;
  };
  const train = await shown('Night Train', [asha, ravi, mira]);
  await shown('Two of them', [asha, ravi, ravi], { values: { popularity: 90 } });
  await shown('All of them', people);
  await shown('Only one of them', [asha, asha, kiran]);
  await shown('Hidden', people, { values: { isActive: false } });
  await shown('Not paid', people, { booking: { status: 'expired' } });
  await shown('Still to come', people, { startsAt: inHours(5) });
  const also = async (id) => (await request(app).get(`/api/movies/${id}/also-seen`).expect(200)).body.items;
  const items = await also(train.id);
  expect(items.map((item) => item.title)).toEqual(['All of them', 'Two of them']);
  expect(Object.keys(items[0]).filter((key) => /user|people|viewer/i.test(key))).toEqual([]);
  expect(await also((await make.movie()).id)).toEqual([]);
  await request(app).get('/api/movies/night-train/also-seen').expect(400);
});

test('the films seen say what was paid for them, also for one year', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  const movie = await make.movie({ title: 'Night Train' });
  const recent = await make.show(movie, screen, inHours(-5));
  const old = await make.show(movie, screen, new Date('2025-06-01T12:00:00Z'));
  const coming = await make.show(movie, screen, inHours(5));
  await make.booking(asha, recent, { ...paid, total: 100 });
  await make.booking(asha, recent, { ...paid, total: 200 });
  await make.booking(asha, recent, { status: 'cancelled', total: 400 });
  await make.booking(asha, old, { ...paid, total: 800 });
  await make.booking(asha, coming, { ...paid, total: 1600 });
  await make.booking(await make.user({ clerkId: 'ravi' }), recent, { ...paid, total: 3200 });
  expect((await films('asha')).spent).toBe(1100);
  expect((await films('asha', '?year=2025')).spent).toBe(800);
  expect((await films('asha', '?q=paper')).spent).toBe(0);
});

test('the reply and the helpful votes are those of the own review', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const film = await make.movie();
  const show = await make.show(film, await make.screen(await make.cinema()), inHours(-10));
  for (const user of [asha, ravi]) await make.booking(user, show, paid);
  const [own, other] = await db
    .insert(reviews)
    .values([{ movieId: film.id, userId: asha.id, rating: 4, text: 'So quiet', reply: 'Thank you' }, { movieId: film.id, userId: ravi.id, rating: 2, text: 'Too quiet' }])
    .returning();
  const kiran = await make.user({ clerkId: 'kiran' });
  await db.insert(reviewVotes).values([[own, ravi], [own, kiran], [other, kiran]].map(([review, user]) => ({ reviewId: review.id, userId: user.id })));
  const seen = async (customer) => (({ reply, helpful, visits }) => [reply, helpful, visits])((await films(customer)).items[0]);
  expect(await seen('asha')).toEqual(['Thank you', 2, 1]);
  expect(await seen('ravi')).toEqual([null, 1, 1]);
});

test('what promo codes saved counts only shows the customer has seen', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  const film = await make.movie();
  const [promo] = await db.insert(promoCodes).values({ code: 'SAVE20', percentOff: 20 }).returning();
  const book = async (hours, discount, values) => make.booking(asha, await make.show(film, screen, inHours(hours)), { ...paid, promoCodeId: promo.id, discount, ...values });
  await book(-10, 100);
  await book(-20, 200);
  await book(-30, 400, { status: 'cancelled' });
  await book(5, 800);
  expect((await films('asha')).saved).toBe(300);
  expect((await films('asha', '?q=paper')).saved).toBe(0);
});

test('the films of each genre are counted once, the most first and only five', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  const see = async (film, hours, values) => make.booking(asha, await make.show(film, screen, inHours(hours)), { ...paid, ...values });
  const train = await make.movie({ genres: ['Drama', 'Crime'] });
  await see(train, -10);
  await see(train, -20);
  await see(await make.movie({ title: 'Reel', genres: ['Crime', 'Comedy'] }), -30);
  await see(await make.movie({ title: 'Coming', genres: ['War'] }), 5);
  const genres = async () => (await request(app).get('/api/me/habits').set(as('asha')).expect(200)).body.genres;
  expect(await genres()).toEqual([{ name: 'Crime', films: 2 }, { name: 'Drama', films: 1 }, { name: 'Comedy', films: 1 }]);
  await see(await make.movie({ title: 'Mixed', genres: ['Action', 'Family', 'History', 'Music'] }), -40);
  expect((await genres()).length).toBe(5);
});
test('the average of the own stars counts from two ratings on', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const rate = async (user, rating) => db.insert(reviews).values({ movieId: (await make.movie()).id, userId: user.id, rating });
  const average = async () => (await request(app).get('/api/me/habits').set(as('asha')).expect(200)).body.averageRating;
  await rate(ravi, 1);
  await rate(asha, 5);
  expect(await average()).toBeNull();
  await rate(asha, 2);
  expect(await average()).toBe(3.5);
});
test('a film names the cinema of the latest visit', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const film = await make.movie();
  const see = async (name, city, hours) => make.booking(asha, await make.show(film, await make.screen(await make.cinema({ name, city })), inHours(hours)), paid);
  await see('Regal', 'Cuttack', -50);
  await see('Palace', 'Puri', -10);
  await see('Galaxy', 'Cuttack', -30);
  await see('Tomorrow', 'Puri', 5);
  expect((await films('asha')).items).toMatchObject([{ visits: 3, lastCinema: 'Palace, Puri' }]);
});
test('films that can be booked again are marked', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  // Each film was seen on a screen of its own, and `next` is its next show there.
  const seen = async (title, values, next) => {
    const film = await make.movie({ title, ...values });
    const screen = await make.screen(await make.cinema());
    await make.booking(asha, await make.show(film, screen, inHours(-30)), paid);
    if (next) await make.show(film, screen, inHours(5), next);
  };
  await seen('Again', {}, {});
  await seen('Withdrawn', {}, { cancelledAt: new Date() });
  await seen('Hidden', { isActive: false }, {});
  await seen('Over');
  expect((await films('asha')).items.filter((film) => film.canBook).map((film) => film.title)).toEqual(['Again']);
});
