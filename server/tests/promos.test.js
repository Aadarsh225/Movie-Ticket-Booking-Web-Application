import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, payments, promoCodes } from '../src/db/schema.js';
import { indianDate } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let show, seats;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  const screen = await make.screen(await make.cinema());
  seats = await make.seats(screen, Array.from({ length: 6 }, (_, index) => ({ row: 'A', number: index + 1 })));
  // A price that does not divide evenly.
  show = await make.show(await make.movie(), screen, inHours(5), { standardPrice: 19999 });
});

const post = (path, body, customer = 'asha') => request(app).post(`/api${path}`).set(as(customer)).send(body);
const book = async (customer, seat = seats[0]) => (await post('/bookings', { showId: show.id, seatIds: [seat.id] }, customer).expect(201)).body.id;
const promo = (values) => send('post', '/promos', { code: 'SAVE20', percentOff: 20, lastDay: null, maxUses: null, ...values });
const apply = (id, code, customer) => post(`/bookings/${id}/promo`, { code }, customer);
const order = async (id, customer) => (await post(`/bookings/${id}/payment`, {}, customer).expect(200)).body;
const verify = (orderId, customer) => post('/payments/verify', demoGateway.approve(orderId), customer);
const codeOf = (response) => response.body.error.code;

test('a code lowers the price that is charged and counted as revenue', async () => {
  await promo().expect(201);
  const id = await book();
  expect((await apply(id, ' save20 ').expect(200)).body).toMatchObject({ total: 16000, discount: 3999, promoCode: 'SAVE20' });
  const { orderId, amount } = await order(id);
  expect(amount).toBe(16000);
  await verify(orderId).expect(200);
  expect((await send('get', '/reports/stats')).body.total.revenue).toBe(16000);
  expect((await send('get', '/promos')).body.items).toMatchObject([{ code: 'SAVE20', uses: 1, revenue: 16000, discount: 3999 }]);
  // The money goes back, so it no longer counts.
  await post(`/bookings/${id}/cancel`, {}).expect(200);
  expect((await send('get', '/promos')).body.items).toMatchObject([{ uses: 0, revenue: 0, discount: 0 }]);
});

test('codes replace each other and never add up', async () => {
  await promo();
  await promo({ code: 'HALF', percentOff: 50 });
  const id = await book();
  await apply(id, 'HALF').expect(200);
  await apply(id, 'SAVE20').expect(200);
  expect((await apply(id, 'SAVE20').expect(200)).body).toMatchObject({ total: 16000, discount: 3999 });
});

test('unknown, switched off and ended codes are refused; the last day still counts', async () => {
  const { body } = await promo({ lastDay: indianDate() });
  await promo({ code: 'ENDED', lastDay: indianDate(inHours(-24)) });
  const id = await book();
  expect(codeOf(await apply(id, 'NOTHING').expect(400))).toBe('PROMO_INVALID');
  expect(codeOf(await apply(id, 'ENDED').expect(400))).toBe('PROMO_INVALID');
  await apply(id, 'SAVE20').expect(200);
  await send('patch', `/promos/${body.id}`, { isActive: false }).expect(200);
  expect(codeOf(await apply(await book('ravi', seats[1]), 'SAVE20', 'ravi').expect(400))).toBe('PROMO_INVALID');
});

test('the limit holds when many customers use a code at once, and a cancelled booking gives its use back', async () => {
  await promo({ maxUses: 2 });
  const people = ['a', 'b', 'c', 'd', 'e'];
  const ids = [];
  for (const [index, person] of people.entries()) ids.push(await book(person, seats[index]));
  const answers = await Promise.all(people.map((person, index) => apply(ids[index], 'SAVE20', person)));
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 200, 409, 409, 409]);

  const winner = answers.findIndex(({ status }) => status === 200);
  const loser = answers.findIndex(({ status }) => status === 409);
  expect(codeOf(answers[loser])).toBe('PROMO_USED_UP');
  await post(`/bookings/${ids[winner]}/cancel`, {}, people[winner]).expect(200);
  await apply(ids[loser], 'SAVE20', people[loser]).expect(200);
});

test('an order made before the price changed is returned, and the booking can still be paid', async () => {
  await promo();
  const id = await book();
  const old = await order(id);
  await apply(id, 'SAVE20').expect(200);
  const current = await order(id);
  expect(current.orderId).not.toBe(old.orderId);

  expect((await verify(old.orderId).expect(200)).body.status).toBe('pending');
  expect((await db.query.payments.findFirst({ where: eq(payments.orderId, old.orderId) })).status).toBe('refunded');
  expect((await verify(current.orderId).expect(200)).body).toMatchObject({ status: 'confirmed', total: 16000 });
});

test('paid, expired and foreign bookings cannot get a discount', async () => {
  await promo();
  const id = await book();
  await apply(id, 'SAVE20', 'ravi').expect(404);
  await db.update(bookings).set({ expiresAt: inHours(-1) }).where(eq(bookings.id, id));
  await apply(id, 'SAVE20').expect(409);
  await db.update(bookings).set({ status: 'confirmed', confirmedAt: new Date(), expiresAt: inHours(1) }).where(eq(bookings.id, id));
  await apply(id, 'SAVE20').expect(409);
});

test('administrators cannot create doubtful codes, and customers cannot create any', async () => {
  await promo().expect(201);
  expect(codeOf(await promo({ code: 'save20' }).expect(409))).toBe('PROMO_EXISTS');
  for (const bad of [{ percentOff: 100 }, { percentOff: 0 }, { percentOff: 12.5 }, { code: 'A B' }, { code: 'X' }, { maxUses: 0 }, { lastDay: 'soon' }]) await promo({ code: 'OTHER', ...bad }).expect(400);
  await request(app).post('/api/admin/promos').set(as('asha')).send({}).expect(403);
});

test('a limited code cannot be collected on expired bookings that are paid later', async () => {
  await promo({ maxUses: 1 });
  const first = await book('asha');
  await apply(first, 'SAVE20', 'asha').expect(200);
  const saved = await order(first, 'asha');
  // Just out of time, so a payment on its way still counts and the use stays taken.
  await db.update(bookings).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(bookings.id, first));
  const second = await book('ravi', seats[1]);
  expect(codeOf(await apply(second, 'SAVE20', 'ravi').expect(409))).toBe('PROMO_USED_UP');
  // Long out of time: the use is free again and the saved order buys nothing.
  await db.update(bookings).set({ expiresAt: new Date(Date.now() - 6 * 60_000) }).where(eq(bookings.id, first));
  await apply(second, 'SAVE20', 'ravi').expect(200);
  expect((await verify(saved.orderId, 'asha').expect(200)).body).toMatchObject({ status: 'cancelled', refund: 'done' });
});

test('visitors see only public codes that still work', async () => {
  const offers = async () => (await request(app).get('/api/offers').expect(200)).body.items;
  const limited = (await promo({ code: 'ONCE', percentOff: 10, maxUses: 1, isPublic: true })).body;
  await promo({ code: 'BEST', percentOff: 30, lastDay: indianDate(), isPublic: true });
  await promo({ code: 'SECRET' });
  await promo({ code: 'ENDED', lastDay: indianDate(inHours(-24)), isPublic: true });
  const { body: off } = await promo({ code: 'OFF', isPublic: true });
  await send('patch', `/promos/${off.id}`, { isActive: false }).expect(200);
  expect(await offers()).toEqual([
    { code: 'BEST', percentOff: 30, lastDay: indianDate(), minSpend: null, firstBooking: false },
    { code: 'ONCE', percentOff: 10, lastDay: null, minSpend: null, firstBooking: false },
  ]);

  const id = await book();
  await apply(id, 'ONCE').expect(200);
  await verify((await order(id)).orderId).expect(200);
  expect((await offers()).map((offer) => offer.code)).toEqual(['BEST']);

  await send('patch', `/promos/${limited.id}`, {}).expect(400);
  const [best] = (await send('get', '/promos')).body.items.filter((item) => item.code === 'BEST');
  await send('patch', `/promos/${best.id}`, { isPublic: false }).expect(200);
  expect(await offers()).toEqual([]);
  // Hidden is not switched off.
  await apply(await book('ravi', seats[1]), 'BEST', 'ravi').expect(200);
});

test('a minimum price is needed for the code, and losing it later drops the code', async () => {
  await promo({ minSpend: 30000, isPublic: true }).expect(201);
  expect((await request(app).get('/api/offers')).body.items).toEqual([{ code: 'SAVE20', percentOff: 20, lastDay: null, minSpend: 30000, firstBooking: false }]);
  const snack = (await send('post', '/snacks', { name: 'Popcorn', price: 10001, isActive: true }).expect(201)).body;
  const id = await book();
  const refused = await apply(id, 'SAVE20').expect(409);
  expect(refused.body.error).toMatchObject({ code: 'PROMO_MIN_SPEND', message: 'This promo code is for bookings of ₹300 or more.' });

  const choose = (quantity) => request(app).put(`/api/bookings/${id}/snacks`).set(as('asha')).send({ items: quantity ? [{ snackId: snack.id, quantity }] : [] });
  await choose(1).expect(200);
  // 19999 + 10001 is exactly the minimum, although the price after the discount is lower.
  expect((await apply(id, 'SAVE20').expect(200)).body).toMatchObject({ total: 24000, discount: 6000 });
  await apply(id, 'SAVE20').expect(200);
  expect((await choose(0).expect(200)).body).toMatchObject({ total: 19999, discount: 0, promoCode: null });
});

test('changing to fewer seats drops a code whose minimum is no longer reached', async () => {
  await promo({ minSpend: 39998 }).expect(201);
  const two = (await post('/bookings', { showId: show.id, seatIds: [seats[0].id, seats[1].id] }).expect(201)).body.id;
  await apply(two, 'SAVE20').expect(200);
  const one = await book();
  expect((await request(app).get(`/api/bookings/${one}`).set(as('asha')).expect(200)).body).toMatchObject({ total: 19999, discount: 0, promoCode: null });
  for (const minSpend of [0, 99.5, '300']) await promo({ code: 'OTHER', minSpend }).expect(400);
});

test('a code for a first booking works once per customer, also with several unpaid bookings', async () => {
  await promo({ firstBooking: true, isPublic: true }).expect(201);
  expect((await request(app).get('/api/offers')).body.items).toMatchObject([{ code: 'SAVE20', firstBooking: true }]);
  const other = await make.show(await make.movie({ title: 'Paper Moons' }), await make.screen(await make.cinema({ name: 'Galaxy' })), inHours(8));
  const [seat] = await make.seats({ id: other.screenId }, [{ row: 'A', number: 1 }]);

  const first = await book();
  const second = (await post('/bookings', { showId: other.id, seatIds: [seat.id] }).expect(201)).body.id;
  const answers = await Promise.all([apply(first, 'SAVE20'), apply(second, 'SAVE20')]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(codeOf(answers.find(({ status }) => status === 409))).toBe('PROMO_FIRST_BOOKING');

  // Changing seats keeps the code, and somebody else can use it as well.
  await post(`/bookings/${second}/cancel`, {}).expect(200);
  await apply(first, 'SAVE20').expect(200);
  const changed = await book('asha', seats[1]);
  expect((await request(app).get(`/api/bookings/${changed}`).set(as('asha'))).body).toMatchObject({ promoCode: 'SAVE20', total: 16000 });
  await apply(await book('ravi', seats[2]), 'SAVE20', 'ravi').expect(200);

  await verify((await order(changed)).orderId).expect(200);
  expect(codeOf(await apply(await book('asha', seats[3]), 'SAVE20').expect(409))).toBe('PROMO_FIRST_BOOKING');
});

test('a customer who paid without the code is no longer new, until that booking is cancelled', async () => {
  await promo({ firstBooking: true }).expect(201);
  const paid = await book();
  await verify((await order(paid)).orderId).expect(200);
  const next = await book('asha', seats[1]);
  expect(codeOf(await apply(next, 'SAVE20').expect(409))).toBe('PROMO_FIRST_BOOKING');
  await post(`/bookings/${paid}/cancel`, {}).expect(200);
  await apply(next, 'SAVE20').expect(200);
});

test('a code that starts later is refused and not offered until its first day', async () => {
  const tomorrow = indianDate(inHours(24));
  const offers = async () => (await request(app).get('/api/offers').expect(200)).body.items.map((offer) => offer.code);
  await promo({ firstDay: tomorrow, lastDay: tomorrow, isPublic: true }).expect(201);
  const id = await book();
  expect(codeOf(await apply(id, 'SAVE20').expect(400))).toBe('PROMO_NOT_STARTED');
  expect(await offers()).toEqual([]);
  expect((await send('get', '/promos')).body.items).toMatchObject([{ firstDay: tomorrow }]);
  await db.update(promoCodes).set({ firstDay: indianDate() });
  await apply(id, 'SAVE20').expect(200);
  expect(await offers()).toEqual(['SAVE20']);
  await promo({ code: 'OTHER', firstDay: tomorrow, lastDay: indianDate() }).expect(400);
});

test('only a code that no booking refers to can be deleted', async () => {
  const { body: unused } = await promo({ code: 'TYPO' }).expect(201);
  const { body: used } = await promo().expect(201);
  const id = await book();
  await apply(id, 'SAVE20').expect(200);
  await post(`/bookings/${id}/cancel`, {}).expect(200);
  await send('delete', `/promos/${unused.id}`).expect(200);
  await send('delete', `/promos/${unused.id}`).expect(404);
  expect(codeOf(await send('delete', `/promos/${used.id}`).expect(409))).toBe('PROMO_IN_USE');
  expect((await send('get', '/promos')).body.items.map((item) => item.code)).toEqual(['SAVE20']);
  await request(app).delete(`/api/admin/promos/${used.id}`).set(as('asha')).expect(403);
});

test('the last day of a code can move, but never before its first day', async () => {
  const [yesterday, tomorrow] = [indianDate(inHours(-24)), indianDate(inHours(24))];
  const { body: code } = await promo({ lastDay: yesterday }).expect(201);
  const id = await book();
  await apply(id, 'SAVE20').expect(400);
  await send('patch', `/promos/${code.id}`, { lastDay: tomorrow }).expect(200);
  await apply(id, 'SAVE20').expect(200);
  expect((await send('patch', `/promos/${code.id}`, { lastDay: null }).expect(200)).body.lastDay).toBeNull();
  const { body: later } = await promo({ code: 'LATER', firstDay: tomorrow }).expect(201);
  expect(codeOf(await send('patch', `/promos/${later.id}`, { lastDay: indianDate() }).expect(409))).toBe('PROMO_DAYS');
  await send('patch', `/promos/${later.id}`, { lastDay: 'soon' }).expect(400);
  await send('patch', `/promos/${later.id}`, { percentOff: 50 }).expect(400);
});

test('a used-up code works again when its limit is raised or removed', async () => {
  const { body: code } = await promo({ maxUses: 1 }).expect(201);
  const ids = [await book('a', seats[0]), await book('b', seats[1]), await book('c', seats[2])];
  await apply(ids[0], 'SAVE20', 'a').expect(200);
  expect(codeOf(await apply(ids[1], 'SAVE20', 'b').expect(409))).toBe('PROMO_USED_UP');
  await send('patch', `/promos/${code.id}`, { maxUses: 2 }).expect(200);
  await apply(ids[1], 'SAVE20', 'b').expect(200);
  await apply(ids[2], 'SAVE20', 'c').expect(409);
  expect((await send('patch', `/promos/${code.id}`, { maxUses: null }).expect(200)).body.maxUses).toBeNull();
  await apply(ids[2], 'SAVE20', 'c').expect(200);
  await send('patch', `/promos/${code.id}`, { maxUses: 0 }).expect(400);
});

test('a code is taken off again, and an order at the lower price is not enough', async () => {
  await promo().expect(201);
  const id = await book();
  const takeOff = (customer = 'asha') => request(app).delete(`/api/bookings/${id}/promo`).set(as(customer));
  await apply(id, 'SAVE20').expect(200);
  const old = await order(id);
  await takeOff('ravi').expect(404);
  expect((await takeOff().expect(200)).body).toMatchObject({ total: 19999, discount: 0, promoCode: null });
  // Nothing to take off is not a mistake.
  expect((await takeOff().expect(200)).body.total).toBe(19999);
  expect((await verify(old.orderId).expect(200)).body.status).toBe('pending');
  const { orderId, amount } = await order(id);
  expect(amount).toBe(19999);
  await verify(orderId).expect(200);
  expect(codeOf(await takeOff().expect(409))).toBe('BOOKING_NOT_PAYABLE');
});
