import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, bookingSeats, seatHolds } from '../src/db/schema.js';
import { expireBookings } from '../src/services/bookings.js';
import { settlePayment } from '../src/services/payments.js';
import { factories, inHours } from './factories.js';
import { demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
beforeEach(reset);
afterAll(() => pool.end());

let show, seats, user;
beforeEach(async () => {
  const screen = await make.screen(await make.cinema());
  seats = await make.seats(screen, [1, 2, 3].map((number) => ({ row: 'A', number })));
  show = await make.show(await make.movie(), screen);
  user = await make.user();
});

async function hold(seat, reference, values) {
  const booking = await make.booking(user, show, { reference, ...values });
  await db.insert(bookingSeats).values({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 20000 });
  await db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: booking.id, heldUntil: values.status === 'confirmed' ? null : booking.expiresAt });
  return booking;
}
const statuses = async () => Object.fromEntries((await db.select().from(bookings)).map((booking) => [booking.reference, booking.status]));

test('only unpaid bookings whose time is up expire, and their seats are released', async () => {
  await hold(seats[0], 'LATE', { expiresAt: inHours(-1) });
  await hold(seats[1], 'WAITING', { expiresAt: inHours(1) });
  await hold(seats[2], 'PAID', { expiresAt: inHours(-1), status: 'confirmed', confirmedAt: new Date() });
  expect(await expireBookings(db)).toBe(1);
  expect(await statuses()).toEqual({ LATE: 'expired', WAITING: 'pending', PAID: 'confirmed' });
  expect((await db.select().from(seatHolds)).map((held) => held.seatId).sort()).toEqual([seats[1].id, seats[2].id].sort());
  expect(await expireBookings(db)).toBe(0);
});

test('a payment that arrives while bookings expire is never lost', async () => {
  const booking = await hold(seats[0], 'RACE', { expiresAt: new Date(Date.now() - 60_000) });
  const payment = await make.payment(booking, { status: 'pending', paymentId: null });
  await Promise.all([expireBookings(db), settlePayment(db, demoGateway, { orderId: payment.orderId, paymentId: 'pay_1' })]);
  expect(await statuses()).toEqual({ RACE: 'confirmed' });
  expect(await db.select().from(seatHolds)).toMatchObject([{ seatId: seats[0].id, heldUntil: null }]);
});

test('in production, jobs cannot be started without the signature of Inngest', async () => {
  const live = testApp({ db, settings: { NODE_ENV: 'production', INNGEST_SIGNING_KEY: `signkey-prod-${'ab'.repeat(32)}` } });
  await hold(seats[0], 'LATE', { expiresAt: inHours(-1) });
  const event = { name: 'inngest/scheduled.timer', data: {} };
  const response = await request(live).post('/api/inngest?fnId=movie-ticket-booking-tidy-bookings&stepId=step').send({ event, events: [event], steps: {}, ctx: { run_id: 'x', attempt: 0, stack: { stack: [], current: 0 } } });
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(await statuses()).toEqual({ LATE: 'pending' });
  // Nor can a stranger register the jobs at another address.
  await request(live).put('/api/inngest').set('Host', 'attacker.example').expect(401);
});
