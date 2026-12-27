import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, payments, seatHolds } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, demoGateway, testApp } from './test-app.js';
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

const start = async (id, customer) => (await post(`/bookings/${id}/payment`, {}, customer).expect(200)).body.orderId;
const pay = async (orderId, customer) => (await post('/demo-gateway/pay', { orderId, approve: true }, customer).expect(200)).body;
const verify = ({ orderId, paymentId, signature }, customer) => post('/payments/verify', { orderId, paymentId, signature }, customer);
const bookingRow = (id) => db.query.bookings.findFirst({ where: eq(bookings.id, id) });
const paymentRow = (orderId) => db.query.payments.findFirst({ where: eq(payments.orderId, orderId) });

test('a verified payment confirms the booking and makes the seats permanent', async () => {
  const id = await book();
  const orderId = await start(id);
  const approval = await pay(orderId);
  // Approval at the gateway is not proof on its own.
  expect((await bookingRow(id)).status).toBe('pending');

  const { body } = await verify(approval).expect(200);
  expect(body).toMatchObject({ id, status: 'confirmed', secondsLeft: 0 });
  expect(await paymentRow(orderId)).toMatchObject({ status: 'paid', paymentId: approval.paymentId });
  expect((await db.select().from(seatHolds)).map((hold) => hold.heldUntil)).toEqual([null, null]);
});

test('forged, swapped and foreign payments are refused and change nothing', async () => {
  const id = await book();
  const orderId = await start(id);
  const approval = demoGateway.approve(orderId);
  const other = demoGateway.approve('order_other');
  for (const forged of [{ signature: 'x' }, { signature: '0'.repeat(64) }, { signature: other.signature }, { paymentId: 'pay_1' }]) {
    expect(codeOf(await verify({ ...approval, ...forged }).expect(400))).toBe('INVALID_SIGNATURE');
  }
  await verify(approval, 'ravi').expect(404);
  await verify(other).expect(404);
  await post('/demo-gateway/pay', { orderId, approve: true }, 'ravi').expect(404);
  await post('/payments/verify', { orderId, paid: true }).expect(400);
  expect((await bookingRow(id)).status).toBe('pending');
  expect((await paymentRow(orderId)).status).toBe('pending');
});

test('the same payment reported many times at once is settled once', async () => {
  const id = await book();
  const approval = await pay(await start(id));
  const answers = await Promise.all(Array.from({ length: 10 }, () => verify(approval)));
  expect(answers.map(({ status }) => status)).toEqual(Array(10).fill(200));
  const { confirmedAt } = await bookingRow(id);
  await verify(approval).expect(200);
  expect((await bookingRow(id)).confirmedAt).toEqual(confirmedAt);
  expect(await db.select().from(payments)).toHaveLength(1);
});

test('a declined payment leaves the booking open for another try', async () => {
  const id = await book();
  const first = await start(id);
  expect((await post('/demo-gateway/pay', { orderId: first, approve: false }).expect(200)).body).toEqual({ approved: false });
  expect((await paymentRow(first)).status).toBe('failed');
  const second = await start(id);
  expect(second).not.toBe(first);
  expect((await verify(await pay(second)).expect(200)).body.status).toBe('confirmed');
});

test('a payment that arrives late still counts while the seats are free', async () => {
  const id = await book();
  const approval = await pay(await start(id));
  await setBooking(id, { status: 'expired', expiresAt: inHours(-1) });
  await db.delete(seatHolds);
  expect((await verify(approval).expect(200)).body.status).toBe('confirmed');
  expect(await db.select().from(seatHolds)).toHaveLength(2);
});

test('an interrupted settlement leaves nothing half done and succeeds later', async () => {
  const id = await book();
  const orderId = await start(id);
  const approval = await pay(orderId);
  await pool.query("alter table bookings add constraint interrupted check (status <> 'confirmed') not valid");
  try {
    await verify(approval).expect(500);
  } finally {
    await pool.query('alter table bookings drop constraint interrupted');
  }
  expect((await paymentRow(orderId)).status).toBe('pending');
  expect((await db.select().from(seatHolds)).every((hold) => hold.heldUntil)).toBe(true);
  expect((await verify(approval).expect(200)).body.status).toBe('confirmed');
});
