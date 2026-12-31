import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, bookingSnacks, payments } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let id, popcorn, cola;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  const screen = await make.screen(await make.cinema());
  const [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  const show = await make.show(await make.movie(), screen);
  id = (await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(201)).body.id;
  popcorn = (await add('Popcorn', 15000).expect(201)).body;
  cola = (await add('Cola', 9050).expect(201)).body;
});

const add = (name, price) => send('post', '/snacks', { name, price, isActive: true });
const post = (path, body) => request(app).post(`/api${path}`).set(as('asha')).send(body);
const choose = (items, customer = 'asha') => request(app).put(`/api/bookings/${id}/snacks`).set(as(customer)).send({ items });
const of = (snack, quantity) => ({ snackId: snack.id, quantity });
const codeOf = (response) => response.body.error.code;

test('snacks are added at the price of the menu, replaced and removed', async () => {
  expect((await choose([of(popcorn, 2), of(cola, 1)]).expect(200)).body).toMatchObject({ total: 20000 + 30000 + 9050, discount: 0 });
  const { body } = await choose([of(cola, 3)]).expect(200);
  expect(body.snacks).toEqual([{ snackId: cola.id, name: 'Cola', price: 9050, quantity: 3 }]);
  expect(body.total).toBe(20000 + 27150);
  expect((await choose([]).expect(200)).body).toMatchObject({ total: 20000, snacks: [] });
  await request(app).put(`/api/bookings/${id}/snacks`).set(as('asha')).send({ items: [{ ...of(cola, 1), price: 1 }] }).expect(400);
});

test('a promo code covers snacks, whichever was added first', async () => {
  await send('post', '/promos', { code: 'SAVE20', percentOff: 20, lastDay: null, maxUses: null }).expect(201);
  await choose([of(popcorn, 1)]).expect(200);
  expect((await post(`/bookings/${id}/promo`, { code: 'SAVE20' }).expect(200)).body).toMatchObject({ total: 28000, discount: 7000 });
  expect((await choose([of(popcorn, 2)]).expect(200)).body).toMatchObject({ total: 40000, discount: 10000, promoCode: 'SAVE20' });
  expect((await choose([]).expect(200)).body).toMatchObject({ total: 16000, discount: 4000 });
});

test('payment, revenue and refund include the snacks, and an order at the old price is not enough', async () => {
  const old = (await post(`/bookings/${id}/payment`).expect(200)).body;
  await choose([of(popcorn, 1)]).expect(200);
  const { orderId, amount } = (await post(`/bookings/${id}/payment`).expect(200)).body;
  expect(amount).toBe(35000);
  expect((await post('/payments/verify', demoGateway.approve(old.orderId)).expect(200)).body.status).toBe('pending');
  expect((await post('/payments/verify', demoGateway.approve(orderId)).expect(200)).body.status).toBe('confirmed');
  expect((await send('get', '/reports/stats')).body.total).toMatchObject({ revenue: 35000, tickets: 1 });
  expect(codeOf(await choose([]).expect(409))).toBe('BOOKING_NOT_PAYABLE');
  expect((await send('get', '/bookings/export')).text).toContain('1 x Popcorn');

  await post(`/bookings/${id}/cancel`).expect(200);
  expect((await db.select().from(payments)).map((payment) => [payment.amount, payment.status]).sort()).toEqual([[20000, 'refunded'], [35000, 'refunded']]);
});

test("other people's bookings, expired bookings and impossible amounts are refused", async () => {
  await choose([of(cola, 1)], 'ravi').expect(404);
  for (const quantity of [0, 11, 1.5]) await choose([of(cola, quantity)]).expect(400);
  await choose([of(cola, 1), of(cola, 2)]).expect(400);
  await db.update(bookings).set({ expiresAt: new Date() }).where(eq(bookings.id, id));
  expect(codeOf(await choose([of(cola, 1)]).expect(409))).toBe('BOOKING_NOT_PAYABLE');
});

test('taking a snack off the menu or changing its price leaves existing bookings alone', async () => {
  await choose([of(popcorn, 1)]).expect(200);
  await send('patch', `/snacks/${popcorn.id}`, { price: 99900 }).expect(200);
  await send('patch', `/snacks/${popcorn.id}`, { isActive: false }).expect(200);
  expect((await request(app).get('/api/snacks').expect(200)).body.items.map((snack) => snack.name)).toEqual(['Cola']);
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha'))).body).toMatchObject({ total: 35000, snacks: [{ price: 15000 }] });
  expect(codeOf(await choose([of(popcorn, 1)]).expect(400))).toBe('SNACK_NOT_AVAILABLE');
  expect(codeOf(await add('Cola', 100).expect(409))).toBe('SNACK_EXISTS');
  await request(app).post('/api/admin/snacks').set(as('asha')).send({ name: 'X', price: 100, isActive: true }).expect(403);
});

test('snacks are handed over once, shortly before the show, and end the free cancellation', async () => {
  const give = () => send('post', `/bookings/${id}/give-snacks`);
  const pay = async () => {
    const { orderId } = (await post(`/bookings/${id}/payment`).expect(200)).body;
    await post('/payments/verify', demoGateway.approve(orderId)).expect(200);
  };
  await choose([of(popcorn, 1)]).expect(200);
  expect(codeOf(await give().expect(409))).toBe('NOT_CONFIRMED');
  await pay();
  const startsIn = (hours) => db.update(bookings).set({ startsAt: inHours(hours) }).where(eq(bookings.id, id));
  await startsIn(5);
  expect(codeOf(await give().expect(409))).toBe('TOO_EARLY');
  await startsIn(3);
  const answers = await Promise.all([give(), give()]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(answers.find(({ status }) => status === 200).body).toMatchObject({ snacksGivenAt: expect.any(String), checkedInAt: null, canCancel: false });
  expect(codeOf(await post(`/bookings/${id}/cancel`).expect(409))).toBe('SNACKS_COLLECTED');
  await send('post', `/bookings/${id}/check-in`).expect(200);
  await post(`/admin/bookings/${id}/give-snacks`).expect(403);
});

test('a booking without snacks has nothing to hand over', async () => {
  await db.update(bookings).set({ status: 'confirmed', confirmedAt: new Date(), startsAt: inHours(1) }).where(eq(bookings.id, id));
  expect(codeOf(await send('post', `/bookings/${id}/give-snacks`).expect(409))).toBe('NO_SNACKS');
});

test('changing seats keeps the snacks and the promo code, at current prices', async () => {
  const { showId, seatIds } = await db.query.bookings.findFirst({ where: eq(bookings.id, id), with: { seats: true } }).then((booking) => ({ showId: booking.showId, seatIds: booking.seats.map((seat) => seat.seatId) }));
  // A code for one booking: the one being replaced must not count.
  const promo = (await send('post', '/promos', { code: 'SAVE20', percentOff: 20, lastDay: null, maxUses: 1 }).expect(201)).body;
  await choose([of(popcorn, 2), of(cola, 1)]).expect(200);
  await post(`/bookings/${id}/promo`, { code: 'SAVE20' }).expect(200);
  const again = async () => {
    const next = (await post('/bookings', { showId, seatIds }).expect(201)).body.id;
    return (await request(app).get(`/api/bookings/${next}`).set(as('asha')).expect(200)).body;
  };
  expect(await again()).toMatchObject({ promoCode: 'SAVE20', discount: 11810, total: 47240, snacks: [{ quantity: expect.any(Number) }, { quantity: expect.any(Number) }] });

  await send('patch', `/snacks/${popcorn.id}`, { price: 20000 }).expect(200);
  await send('patch', `/snacks/${cola.id}`, { isActive: false }).expect(200);
  await send('patch', `/promos/${promo.id}`, { isActive: false }).expect(200);
  const last = await again();
  expect(last).toMatchObject({ promoCode: null, discount: 0, total: 60000, snacks: [{ name: 'Popcorn', price: 20000, quantity: 2 }] });

  // An old hold that has run out is not brought back.
  await db.update(bookings).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(bookings.id, last.id));
  expect(await again()).toMatchObject({ total: 20000, snacks: [] });
});

test('customers see which snacks are vegetarian, and nothing is claimed about the others', async () => {
  await send('patch', `/snacks/${popcorn.id}`, { vegetarian: true }).expect(200);
  // Another change leaves the mark alone.
  await send('patch', `/snacks/${popcorn.id}`, { price: 16000 }).expect(200);
  await send('post', '/snacks', { name: 'Chicken roll', price: 20000, isActive: true, vegetarian: false }).expect(201);
  const marks = async () => (await request(app).get('/api/snacks').expect(200)).body.items.map(({ name, vegetarian }) => [name, vegetarian]);
  expect(await marks()).toEqual([['Chicken roll', false], ['Cola', null], ['Popcorn', true]]);
  await send('patch', `/snacks/${popcorn.id}`, { vegetarian: null }).expect(200);
  expect((await marks())[2]).toEqual(['Popcorn', null]);
  await send('patch', `/snacks/${popcorn.id}`, { vegetarian: 'yes' }).expect(400);
});

test('staff see how much of each snack was sold, at the price it was sold for', async () => {
  const sales = async () => (await send('get', '/snacks').expect(200)).body.items.map(({ name, sold, income }) => [name, sold, income]);
  await choose([of(popcorn, 2)]).expect(200);
  // Not paid yet.
  expect(await sales()).toEqual([['Cola', 0, 0], ['Popcorn', 0, 0]]);
  const { orderId } = (await post(`/bookings/${id}/payment`).expect(200)).body;
  await post('/payments/verify', demoGateway.approve(orderId)).expect(200);
  await send('patch', `/snacks/${popcorn.id}`, { price: 99900 }).expect(200);
  expect(await sales()).toEqual([['Cola', 0, 0], ['Popcorn', 2, 30000]]);
  await post(`/bookings/${id}/cancel`).expect(200);
  expect(await sales()).toEqual([['Cola', 0, 0], ['Popcorn', 0, 0]]);
});

test('customers see the allergens that staff stated, and none are claimed otherwise', async () => {
  await send('patch', `/snacks/${popcorn.id}`, { allergens: ' milk, nuts ' }).expect(200);
  await send('patch', `/snacks/${popcorn.id}`, { price: 16000 }).expect(200);
  const stated = async () => (await request(app).get('/api/snacks').expect(200)).body.items.map(({ name, allergens }) => [name, allergens]);
  expect(await stated()).toEqual([['Cola', null], ['Popcorn', 'milk, nuts']]);
  await send('patch', `/snacks/${popcorn.id}`, { allergens: '' }).expect(200);
  expect((await stated())[1]).toEqual(['Popcorn', null]);
  await send('patch', `/snacks/${popcorn.id}`, { allergens: 'x'.repeat(121) }).expect(400);
});

test('only a snack that no booking refers to can be deleted', async () => {
  await choose([of(popcorn, 1)]).expect(200);
  await send('delete', `/snacks/${cola.id}`).expect(200);
  await send('delete', `/snacks/${cola.id}`).expect(404);
  expect(codeOf(await send('delete', `/snacks/${popcorn.id}`).expect(409))).toBe('SNACK_IN_USE');
  expect((await send('get', '/snacks')).body.items.map((snack) => snack.name)).toEqual(['Popcorn']);
  await request(app).delete(`/api/admin/snacks/${popcorn.id}`).set(as('asha')).expect(403);
});

test('the snacks of the latest paid booking are offered again, without those no longer sold', async () => {
  const last = async (customer = 'asha') => (await request(app).get('/api/bookings/last-snacks').set(as(customer)).expect(200)).body.items;
  await choose([of(popcorn, 2), of(cola, 1)]).expect(200);
  // Not paid yet.
  expect(await last()).toEqual([]);
  await db.update(bookings).set({ status: 'confirmed', confirmedAt: inHours(-1) }).where(eq(bookings.id, id));
  const { userId, showId } = await db.query.bookings.findFirst();
  const ordered = async (values, snack) => {
    const booking = await make.booking({ id: userId }, { id: showId, startsAt: inHours(5) }, values);
    if (snack) await db.insert(bookingSnacks).values({ bookingId: booking.id, snackId: snack.id, name: snack.name, price: snack.price, quantity: 5 });
  };
  await ordered({ status: 'confirmed', confirmedAt: inHours(-2) }, cola);
  await ordered({ status: 'cancelled', confirmedAt: new Date() }, cola);
  await ordered({ status: 'confirmed', confirmedAt: new Date() });
  expect(await last()).toEqual([{ snackId: cola.id, name: 'Cola', quantity: 1 }, { snackId: popcorn.id, name: 'Popcorn', quantity: 2 }]);
  await send('patch', `/snacks/${cola.id}`, { isActive: false }).expect(200);
  expect(await last()).toEqual([{ snackId: popcorn.id, name: 'Popcorn', quantity: 2 }]);
  expect(await last('ravi')).toEqual([]);
  await request(app).get('/api/bookings/last-snacks').expect(401);
});

test('the snack sold most in the last 30 days is marked, without saying how much was sold', async () => {
  const menu = async () => (await request(app).get('/api/snacks').expect(200)).body.items;
  const popular = async () => (await menu()).filter((snack) => snack.popular).map((snack) => snack.name);
  expect(await popular()).toEqual([]);
  const { userId, showId } = await db.query.bookings.findFirst();
  const ordered = async (snack, quantity, values) => {
    const booking = await make.booking({ id: userId }, { id: showId, startsAt: inHours(5) }, values);
    await db.insert(bookingSnacks).values({ bookingId: booking.id, snackId: snack.id, name: snack.name, price: snack.price, quantity });
  };
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  await ordered(cola, 2, paid);
  await ordered(cola, 2, paid);
  await ordered(popcorn, 3, paid);
  await ordered(popcorn, 9, { status: 'cancelled', confirmedAt: new Date() });
  await ordered(popcorn, 9, { status: 'confirmed', confirmedAt: inHours(-31 * 24) });
  expect(await popular()).toEqual(['Cola']);
  expect(await menu()).toEqual([
    { id: cola.id, name: 'Cola', price: 9050, vegetarian: cola.vegetarian, allergens: cola.allergens, popular: true },
    { id: popcorn.id, name: 'Popcorn', price: 15000, vegetarian: popcorn.vegetarian, allergens: popcorn.allergens, popular: false },
  ]);
  await send('patch', `/snacks/${cola.id}`, { isActive: false }).expect(200);
  expect(await popular()).toEqual(['Popcorn']);
});
