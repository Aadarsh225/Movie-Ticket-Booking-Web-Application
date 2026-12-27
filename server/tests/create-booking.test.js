import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, bookingSeats, seatHolds, users } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
afterAll(() => pool.end());

let app, show, seat, screen;

beforeEach(async () => {
  await reset();
  // A new app has a fresh rate limit.
  app = testApp({ db });
  screen = await make.screen(await make.cinema());
  show = await make.show(await make.movie(), screen);
  const rows = await make.seats(screen, [
    { row: 'A', number: 1 },
    { row: 'A', number: 2 },
    { row: 'B', number: 1, category: 'premium' },
    { row: 'C', number: 1, category: 'recliner' },
  ]);
  seat = Object.fromEntries(rows.map((row) => [`${row.row}${row.number}`, row.id]));
});

const book = (labels, { customer = 'asha', ...extra } = {}) =>
  request(app).post('/api/bookings').set(as(customer)).send({ showId: show.id, seatIds: labels.map((label) => seat[label]), ...extra });

test('a booking holds the seats for ten minutes at the prices of the show', async () => {
  const { body } = await book(['A1', 'B1', 'C1']).expect(201);
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, body.id) });
  expect(booking).toMatchObject({ status: 'pending', total: 95000, movieTitle: 'Night Train', cinemaName: 'Regal', cinemaAddress: '1 Main Road, Bhubaneswar', screenName: 'Screen 1', startsAt: show.startsAt });
  expect(booking.reference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  expect((booking.expiresAt - Date.now()) / 60_000).toBeCloseTo(10, 1);

  const items = await db.select().from(bookingSeats);
  expect(Object.fromEntries(items.map((item) => [item.label, item.price]))).toEqual({ A1: 20000, B1: 30000, C1: 45000 });
  const holds = await db.select().from(seatHolds);
  expect(holds.map((hold) => hold.heldUntil)).toEqual(Array(3).fill(booking.expiresAt));
});

test('prices, users and statuses in the request are refused', async () => {
  for (const extra of [{ total: 1 }, { price: 1 }, { status: 'confirmed' }, { userId: show.id }]) await book(['A1'], extra).expect(400);
  expect(await db.select().from(bookings)).toHaveLength(0);
});

test('invalid seat choices are refused', async () => {
  const otherScreen = await make.screen(await make.cinema(), { name: 'Elsewhere' });
  const [foreign] = await make.seats(otherScreen, [{ row: 'A', number: 1 }]);
  const send = (seatIds) => request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds });
  await send([]).expect(400);
  await send([seat.A1, seat.A1]).expect(400);
  await send(['A1']).expect(400);
  expect((await send([seat.A1, foreign.id]).expect(400)).body.error.code).toBe('INVALID_SEATS');
  expect(await db.select().from(seatHolds)).toHaveLength(0);
});

test('visitors cannot book and started shows cannot be booked', async () => {
  await request(app).post('/api/bookings').send({ showId: show.id, seatIds: [seat.A1] }).expect(401);
  show = await make.show(await make.movie(), screen, inHours(-1));
  expect((await book(['A1']).expect(404)).body.error.code).toBe('SHOW_NOT_AVAILABLE');
});

test('of many customers wanting one seat, one gets it and nothing is left behind for the rest', async () => {
  const responses = await Promise.all(Array.from({ length: 12 }, (_, index) => book(['A1', 'A2'], { customer: `customer${index}` })));
  const statuses = responses.map(({ status }) => status).sort();
  expect(statuses).toEqual([201, ...Array(11).fill(409)]);
  expect(responses.find(({ status }) => status === 409).body.error).toMatchObject({ code: 'SEATS_TAKEN', details: { seats: ['A1', 'A2'] } });
  expect(await db.select().from(bookings)).toHaveLength(1);
  expect(await db.select().from(bookingSeats)).toHaveLength(2);
});

test('choosing again replaces the earlier unpaid booking for the same show', async () => {
  const first = (await book(['A1', 'A2']).expect(201)).body;
  await book(['A2', 'B1']).expect(201);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, first.id) })).status).toBe('cancelled');
  expect((await db.select().from(seatHolds)).map((hold) => hold.seatId).sort()).toEqual([seat.A2, seat.B1].sort());
});

test('failing to get new seats keeps the earlier booking', async () => {
  const first = (await book(['A1']).expect(201)).body;
  await book(['B1'], { customer: 'ravi' }).expect(201);
  await book(['A2', 'B1']).expect(409);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, first.id) })).status).toBe('pending');
  expect((await db.select().from(seatHolds).where(eq(seatHolds.bookingId, first.id))).map((hold) => hold.seatId)).toEqual([seat.A1]);
});

test('one customer sending simultaneous requests ends with one held booking', async () => {
  await make.user({ clerkId: 'asha' });
  await Promise.all([book(['A1']), book(['A2']), book(['B1']), book(['C1'])]);
  const pending = await db.select().from(bookings).where(eq(bookings.status, 'pending'));
  expect(pending).toHaveLength(1);
  expect(await db.select().from(seatHolds)).toHaveLength(1);
  expect(await db.select().from(users)).toHaveLength(1);
});

test('booking attempts are limited per customer', async () => {
  for (let i = 0; i < 10; i++) await book([]);
  await book(['A1']).expect(429);
  await book(['A1'], { customer: 'ravi' }).expect(201);
});
