import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, payments } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());

let show, seats;
beforeEach(async () => {
  await reset();
  const screen = await make.screen(await make.cinema());
  seats = await make.seats(screen, [{ row: 'A', number: 1 }, { row: 'A', number: 2, category: 'premium' }]);
  show = await make.show(await make.movie(), screen);
});

const post = (path, body, customer = 'asha') => request(app).post(`/api${path}`).set(as(customer)).send(body);
const codeOf = (response) => response.body.error.code;
const setBooking = (id, values) => db.update(bookings).set(values).where(eq(bookings.id, id));

async function book(customer = 'asha') {
  const { body } = await post('/bookings', { showId: show.id, seatIds: seats.map((seat) => seat.id) }, customer).expect(201);
  return body.id;
}

test('an order takes its amount from the booking, whatever the request says', async () => {
  const id = await book();
  const { body } = await post(`/bookings/${id}/payment`, { amount: 1 }).expect(200);
  expect(body.amount).toBe(50000);
  expect(await db.select().from(payments)).toMatchObject([{ bookingId: id, orderId: body.orderId, amount: 50000, status: 'pending' }]);
});

test('starting again, even at the same moment, reuses the open order', async () => {
  const id = await book();
  const answers = await Promise.all(Array.from({ length: 5 }, () => post(`/bookings/${id}/payment`).expect(200)));
  expect(new Set(answers.map(({ body }) => body.orderId)).size).toBe(1);
  expect(await db.select().from(payments)).toHaveLength(1);
});

test('expired, cancelled, paid and foreign bookings cannot be paid', async () => {
  const id = await book();
  const start = (customer) => post(`/bookings/${id}/payment`, {}, customer);
  expect(codeOf(await start('ravi').expect(404))).toBe('BOOKING_NOT_FOUND');
  await setBooking(id, { expiresAt: inHours(-1) });
  expect(codeOf(await start().expect(409))).toBe('BOOKING_NOT_PAYABLE');
  await setBooking(id, { status: 'cancelled', expiresAt: inHours(1) });
  expect(codeOf(await start().expect(409))).toBe('BOOKING_NOT_PAYABLE');
  await setBooking(id, { status: 'confirmed', confirmedAt: new Date() });
  expect(codeOf(await start().expect(409))).toBe('ALREADY_PAID');
  await request(app).post(`/api/bookings/${id}/payment`).expect(401);
  expect(await db.select().from(payments)).toEqual([]);
});
