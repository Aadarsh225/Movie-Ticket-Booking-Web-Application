import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, shows } from '../src/db/schema.js';
import { indianDate } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let movie, screen, seat;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  movie = await make.movie({ runtime: 100 });
  screen = await make.screen(await make.cinema());
  [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
});

const prices = { standard: 20000, premium: 30000, recliner: 45000 };
const START = inHours(48);
const minutesAfter = (minutes) => new Date(START.getTime() + minutes * 60_000).toISOString();
const create = (change) => send('post', '/shows', { movieId: movie.id, screenId: screen.id, startsAt: START.toISOString(), prices, ...change });
const codeOf = (response) => response.body.error.code;

test('a show ends after the running time and is offered to customers', async () => {
  const { body: show } = await create().expect(201);
  expect(show).toMatchObject({ endsAt: minutesAfter(100), prices, movie: { title: 'Night Train' }, seatCount: 1, soldSeats: 0 });
  expect((await request(app).get(`/api/movies/${movie.id}/shows`)).body.items.map((item) => item.id)).toEqual([show.id]);
});

test('shows cannot overlap, counting 15 minutes for cleaning', async () => {
  await create().expect(201);
  expect(codeOf(await create({ startsAt: minutesAfter(114) }).expect(409))).toBe('SHOW_OVERLAP');
  expect(codeOf(await create({ startsAt: minutesAfter(-114) }).expect(409))).toBe('SHOW_OVERLAP');
  await create({ startsAt: minutesAfter(115) }).expect(201);
  await create({ startsAt: minutesAfter(-115) }).expect(201);
});

test('past times, bad prices and unusable screens or movies are refused', async () => {
  expect(codeOf(await create({ startsAt: inHours(-1).toISOString() }).expect(400))).toBe('SHOW_IN_PAST');
  await create({ startsAt: '2030-01-01 10:00' }).expect(400);
  for (const bad of [0, 99.5, -100]) await create({ prices: { ...prices, premium: bad } }).expect(400);
  const noSeats = await make.screen(await make.cinema(), { name: 'Empty' });
  expect(codeOf(await create({ screenId: noSeats.id }).expect(400))).toBe('SCREEN_HAS_NO_SEATS');
  const closed = await make.screen(await make.cinema({ isActive: false }));
  expect(codeOf(await create({ screenId: closed.id }).expect(400))).toBe('SCREEN_NOT_AVAILABLE');
  expect(codeOf(await create({ screenId: movie.id }).expect(400))).toBe('SCREEN_NOT_AVAILABLE');
  const hidden = await make.movie({ isActive: false });
  expect(codeOf(await create({ movieId: hidden.id }).expect(400))).toBe('MOVIE_NOT_AVAILABLE');
});

test('with bookings, prices may change for new customers but the time may not', async () => {
  const { body: show } = await create();
  await send('patch', `/shows/${show.id}`, { startsAt: minutesAfter(30) }).expect(200);
  const { body } = await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(201);

  expect(codeOf(await send('patch', `/shows/${show.id}`, { startsAt: minutesAfter(60) }).expect(409))).toBe('SHOW_HAS_BOOKINGS');
  await send('patch', `/shows/${show.id}`, { prices: { ...prices, standard: 25000 } }).expect(200);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, body.id) })).total).toBe(20000);
  expect(codeOf(await send('delete', `/shows/${show.id}`).expect(409))).toBe('SHOW_HAS_BOOKINGS');
});

test('a booking made while the show is being changed uses the new price', async () => {
  const { body: show } = await create();
  await make.user({ clerkId: 'asha' });
  let pending;
  await db.transaction(async (tx) => {
    await tx.select().from(shows).where(eq(shows.id, show.id)).for('update');
    pending = request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).then((response) => response);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await tx.update(shows).set({ standardPrice: 99900 }).where(eq(shows.id, show.id));
  });
  const { body } = await pending;
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, body.id) })).total).toBe(99900);
});

test('a show without bookings can be deleted once', async () => {
  const { body: show } = await create();
  await send('delete', `/shows/${show.id}`).expect(200);
  await send('delete', `/shows/${show.id}`).expect(404);
});

test('the list can be narrowed by day, movie and cinema', async () => {
  const { body: show } = await create();
  const other = await make.show(await make.movie(), await make.screen(await make.cinema()), inHours(100));
  await make.show(movie, screen, inHours(-10));
  const ids = async (query) => (await send('get', `/shows?${query}`).expect(200)).body.items.map((item) => item.id);
  expect(await ids('')).toEqual([show.id, other.id]);
  expect(await ids(`date=${indianDate(START)}`)).toEqual([show.id]);
  expect(await ids(`movieId=${other.movieId}`)).toEqual([other.id]);
  expect(await ids(`cinemaId=${show.cinema.id}`)).toEqual([show.id]);
});

test('customers are refused', async () => {
  await request(app).post('/api/admin/shows').set(as('customer')).send({}).expect(403);
});
