import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, bookingSeats, cinemas, movies, payments, screens, seatHolds, seats, shows, users } from '../src/db/schema.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
afterAll(() => pool.end());

const UNIQUE = '23505';
const FOREIGN_KEY = ['23503', '23001'];
const CHECK = '23514';
const OVERLAP = '23P01';

const at = (time) => new Date(`2027-01-10T${time}:00Z`);
let world;

async function insert(table, values) {
  const [row] = await db.insert(table).values(values).returning();
  return row;
}

async function errorCode(query) {
  try {
    await query;
  } catch (error) {
    return error.cause?.code;
  }
  return 'no error';
}

const show = (start, end, free, extra) => ({
  movieId: world.movie.id,
  screenId: world.screen.id,
  startsAt: at(start),
  endsAt: at(end),
  screenFreeAt: at(free),
  standardPrice: 20000,
  premiumPrice: 30000,
  reclinerPrice: 45000,
  language: 'en',
  ...extra,
});

const booking = (reference, extra) => ({
  reference,
  userId: world.user.id,
  showId: world.show.id,
  total: 20000,
  expiresAt: at('09:00'),
  movieTitle: 'Night Train',
  cinemaName: 'Regal',
  cinemaAddress: '1 Main Road',
  screenName: 'Screen 1',
  startsAt: at('10:00'),
  ...extra,
});

beforeEach(async () => {
  await reset();
  world = {};
  world.user = await insert(users, { clerkId: 'user_1', name: 'Asha', email: 'asha@example.com' });
  world.movie = await insert(movies, { title: 'Night Train', runtime: 120, language: 'en', releaseDate: '2026-12-01' });
  const cinema = await insert(cinemas, { name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road' });
  world.screen = await insert(screens, { cinemaId: cinema.id, name: 'Screen 1' });
  world.otherScreen = await insert(screens, { cinemaId: cinema.id, name: 'Screen 2' });
  world.seat = await insert(seats, { screenId: world.screen.id, row: 'A', number: 1 });
  world.show = await insert(shows, show('10:00', '12:00', '12:15'));
});

test('shows on one screen cannot overlap, including cleaning time', async () => {
  expect(await errorCode(insert(shows, show('11:00', '13:00', '13:15')))).toBe(OVERLAP);
  expect(await errorCode(insert(shows, show('12:10', '14:00', '14:15')))).toBe(OVERLAP);
  expect(await errorCode(insert(shows, show('12:15', '14:00', '14:15')))).toBe('no error');
  expect(await errorCode(insert(shows, show('10:00', '12:00', '12:15', { screenId: world.otherScreen.id })))).toBe('no error');
});

test('simultaneous overlapping shows leave exactly one', async () => {
  const codes = await Promise.all(Array.from({ length: 8 }, () => errorCode(insert(shows, show('18:00', '20:00', '20:15')))));
  expect(codes.filter((code) => code === 'no error')).toHaveLength(1);
});

test('shows need ordered times and positive prices', async () => {
  expect(await errorCode(insert(shows, show('16:00', '15:00', '16:30')))).toBe(CHECK);
  expect(await errorCode(insert(shows, show('16:00', '18:00', '18:15', { premiumPrice: 0 })))).toBe(CHECK);
});

test('a seat can be held only once per show', async () => {
  const first = await insert(bookings, booking('REF1'));
  const second = await insert(bookings, booking('REF2'));
  const hold = { showId: world.show.id, seatId: world.seat.id, heldUntil: at('09:00') };
  await insert(seatHolds, { ...hold, bookingId: first.id });
  expect(await errorCode(insert(seatHolds, { ...hold, bookingId: second.id }))).toBe(UNIQUE);
});

test('bookings start pending, have unique references and need a time when confirmed', async () => {
  expect((await insert(bookings, booking('REF1'))).status).toBe('pending');
  expect(await errorCode(insert(bookings, booking('REF1')))).toBe(UNIQUE);
  expect(await errorCode(insert(bookings, booking('REF2', { status: 'confirmed' })))).toBe(CHECK);
  expect(await errorCode(insert(bookings, booking('REF3', { total: 0 })))).toBe(CHECK);
});

test('a payment cannot be paid without a gateway payment, and ids are never reused', async () => {
  const { id: bookingId } = await insert(bookings, booking('REF1'));
  const payment = { bookingId, orderId: 'order_1', amount: 20000 };
  expect((await insert(payments, payment)).status).toBe('pending');
  expect(await errorCode(insert(payments, payment))).toBe(UNIQUE);
  expect(await errorCode(insert(payments, { ...payment, orderId: 'order_2', status: 'paid' }))).toBe(CHECK);
  await insert(payments, { ...payment, orderId: 'order_3', paymentId: 'pay_1', status: 'paid' });
  expect(await errorCode(insert(payments, { ...payment, orderId: 'order_4', paymentId: 'pay_1' }))).toBe(UNIQUE);
});

test('nothing a booking depends on can be deleted', async () => {
  const { id: bookingId } = await insert(bookings, booking('REF1'));
  await insert(bookingSeats, { bookingId, seatId: world.seat.id, label: 'A1', category: 'standard', price: 20000 });
  for (const [table, row] of [[shows, world.show], [users, world.user], [seats, world.seat], [movies, world.movie], [screens, world.screen]]) {
    expect(FOREIGN_KEY).toContain(await errorCode(db.delete(table).where(eq(table.id, row.id))));
  }
});
