import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { seatHolds } from '../src/db/schema.js';
import { indianDate, indianDayRange } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
beforeEach(reset);
afterAll(() => pool.end());

const showIds = async (movie, query = '') => (await request(app).get(`/api/movies/${movie.id}/shows${query}`).expect(200)).body.items.map((show) => show.id);

test('Indian days start at 18:30 UTC the day before', () => {
  expect(indianDate(new Date('2027-01-09T18:29:59Z'))).toBe('2027-01-09');
  expect(indianDate(new Date('2027-01-09T18:30:00Z'))).toBe('2027-01-10');
  expect(indianDayRange('2027-01-10').start.toISOString()).toBe('2027-01-09T18:30:00.000Z');
});

test('only future shows at active cinemas and screens are offered, soonest first', async () => {
  const movie = await make.movie();
  const cinema = await make.cinema();
  const screen = await make.screen(cinema);
  const later = await make.show(movie, screen, inHours(10));
  const sooner = await make.show(movie, screen, inHours(5));
  await make.show(movie, screen, inHours(-1));
  await make.show(movie, await make.screen(cinema, { name: 'Closed', isActive: false }));
  await make.show(movie, await make.screen(await make.cinema({ isActive: false })));
  await make.show(await make.movie({ title: 'Other' }), await make.screen(cinema, { name: 'Screen 2' }));
  expect(await showIds(movie)).toEqual([sooner.id, later.id]);
});

test('the date filter uses the Indian day, including both edges', async () => {
  const movie = await make.movie();
  const screen = await make.screen(await make.cinema());
  const date = indianDate(inHours(72));
  const { start, end } = indianDayRange(date);
  await make.show(movie, screen, new Date(start.getTime() - 180 * 60_000));
  const first = await make.show(movie, screen, start);
  const last = await make.show(movie, screen, new Date(end.getTime() - 1000));
  expect(await showIds(movie, `?date=${date}`)).toEqual([first.id, last.id]);
});

test('show details contain what the booking pages need', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()));
  const { body } = await request(app).get(`/api/shows/${show.id}`).expect(200);
  expect(body).toMatchObject({
    id: show.id,
    prices: { standard: 20000, premium: 30000, recliner: 45000 },
    movie: { title: 'Night Train' },
    cinema: { name: 'Regal', city: 'Bhubaneswar' },
    screen: { name: 'Screen 1' },
  });
});

test('started shows and shows of hidden movies cannot be opened', async () => {
  const screen = await make.screen(await make.cinema());
  const started = await make.show(await make.movie(), screen, inHours(-1));
  const hidden = await make.show(await make.movie({ isActive: false }), screen);
  for (const { id } of [started, hidden]) {
    const { body } = await request(app).get(`/api/shows/${id}`).expect(404);
    expect(body.error.code).toBe('SHOW_NOT_AVAILABLE');
  }
});

test('invalid dates and unknown movies are rejected', async () => {
  const movie = await make.movie();
  await request(app).get(`/api/movies/${movie.id}/shows?date=2027-02-30`).expect(400);
  await request(app).get('/api/movies/00000000-0000-4000-8000-000000000000/shows').expect(404);
});

test('a showtime tells how many seats are taken, without holds that have ended', async () => {
  const screen = await make.screen(await make.cinema());
  const movie = await make.movie();
  const show = await make.show(movie, screen);
  const list = await make.seats(screen, [1, 2, 3, 4].map((number) => ({ row: 'A', number })));
  const booking = await make.booking(await make.user(), show);
  const hold = (seat, heldUntil) => ({ showId: show.id, seatId: seat.id, bookingId: booking.id, heldUntil });
  await db.insert(seatHolds).values([hold(list[0], null), hold(list[1], inHours(1)), hold(list[2], inHours(-1))]);
  await make.seats(await make.screen(await make.cinema()), [{ row: 'A', number: 1 }]);
  const { body } = await request(app).get(`/api/movies/${movie.id}/shows`).expect(200);
  expect(body.items).toMatchObject([{ seatCount: 4, takenSeats: 2 }]);
});

test('shows that begin within three hours and have a free seat are listed, also for one city', async () => {
  const movie = await make.movie();
  const near = await make.screen(await make.cinema());
  const far = await make.screen(await make.cinema({ name: 'Palace', city: 'Puri' }));
  const [seat] = await make.seats(near, [{ row: 'A', number: 1 }]);
  await make.seats(far, [{ row: 'A', number: 1 }]);
  const soldOut = await make.show(movie, near, inHours(0.2));
  await db.insert(seatHolds).values({ showId: soldOut.id, seatId: seat.id, bookingId: (await make.booking(await make.user(), soldOut)).id, heldUntil: null });
  const last = await make.show(movie, near, inHours(2.9));
  const first = await make.show(movie, far, inHours(0.5));
  await make.show(movie, far, inHours(3.1));
  const soon = async (query) => (await request(app).get(`/api/shows/soon${query}`).expect(200)).body.items;
  expect(await soon('')).toMatchObject([{ id: first.id, movie: { title: 'Night Train' }, cinema: { city: 'Puri' } }, { id: last.id }]);
  expect((await soon('?city=Puri')).map((show) => show.id)).toEqual([first.id]);
  expect(await soon('?city=Cuttack')).toEqual([]);
  await request(app).get('/api/shows/soon?when=now').expect(400);
});

test('a showtime tells how many wheelchair spaces are free, without taken, held or broken ones', async () => {
  const screen = await make.screen(await make.cinema());
  const movie = await make.movie();
  const [first, second] = [await make.show(movie, screen), await make.show(movie, screen, inHours(10))];
  const list = await make.seats(screen, [1, 2, 3, 4].map((number) => ({ row: 'A', number, wheelchair: true })));
  await make.seats(screen, [{ row: 'B', number: 1 }, { row: 'B', number: 2, wheelchair: true, outOfOrder: true }]);
  const booking = await make.booking(await make.user(), first);
  const hold = (seat, heldUntil) => ({ showId: first.id, seatId: seat.id, bookingId: booking.id, heldUntil });
  await db.insert(seatHolds).values([hold(list[0], null), hold(list[1], inHours(1)), hold(list[2], inHours(-1))]);
  const { body } = await request(app).get(`/api/movies/${movie.id}/shows`).expect(200);
  expect(body.items.map((show) => [show.id, show.freeWheelchairSpaces])).toEqual([[first.id, 2], [second.id, 4]]);
});
