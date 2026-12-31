import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { bookingSnacks, payments, promoCodes, seatHolds, seats, shows, snacks } from '../src/db/schema.js';
import { bookingsCsv, MAX_ROWS } from '../src/services/admin/export.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const refund = vi.fn(demoGateway.refund);
const app = testApp({ db, gateway: { ...demoGateway, refund } });
const send = adminClient(app);
afterAll(() => pool.end());

let show, seat;
beforeEach(async () => {
  await reset();
  refund.mockClear();
  await make.user({ clerkId: 'boss', role: 'admin', name: 'Boss', email: 'boss@example.com' });
  await make.user({ clerkId: 'asha', name: 'Asha Rao', email: 'asha@example.com' });
  const screen = await make.screen(await make.cinema());
  [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  show = await make.show(await make.movie(), screen);
});

const post = (path, body) => request(app).post(`/api${path}`).set(as('asha')).send(body);
async function book({ paid }) {
  const { id } = (await post('/bookings', { showId: show.id, seatIds: [seat.id] }).expect(201)).body;
  if (paid) {
    const { orderId } = (await post(`/bookings/${id}/payment`).expect(200)).body;
    await post('/payments/verify', demoGateway.approve(orderId)).expect(200);
  }
  return id;
}
const cancel = (id) => send('post', `/bookings/${id}/cancel`);

test('cancelling a paid booking refunds it, frees the seats and lowers the revenue', async () => {
  const id = await book({ paid: true });
  expect((await send('get', '/reports/stats')).body.total.revenue).toBe(20000);
  const { body } = await cancel(id).expect(200);
  expect(body).toMatchObject({ status: 'cancelled', refund: 'done', user: { id: expect.any(String), name: 'Asha Rao' } });
  expect(await db.select().from(payments)).toMatchObject([{ status: 'refunded', refundId: expect.any(String) }]);
  expect(await db.select().from(seatHolds)).toEqual([]);
  expect((await send('get', '/reports/stats')).body.total.revenue).toBe(0);
  // The customer sees it, and the seat can be sold again.
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha'))).body).toMatchObject({ status: 'cancelled', refund: 'done' });
  await book({ paid: true });
});

test('cancelling at the same moment refunds once', async () => {
  const id = await book({ paid: true });
  const answers = await Promise.all([cancel(id), cancel(id), cancel(id)]);
  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(refund).toHaveBeenCalledOnce();
});

test('a refund the gateway refuses stays due, and cancelling again completes it', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  refund.mockRejectedValueOnce(new Error('Gateway is down'));
  const id = await book({ paid: true });
  expect((await cancel(id).expect(200)).body).toMatchObject({ status: 'cancelled', refund: 'due' });
  expect((await send('get', '/reports/stats')).body.total.revenue).toBe(0);
  expect((await cancel(id).expect(200)).body.refund).toBe('done');
  logged.mockRestore();
});

test('an unpaid booking is cancelled without a refund, and an expired one is refused', async () => {
  const id = await book({ paid: false });
  expect((await cancel(id).expect(200)).body).toMatchObject({ status: 'cancelled', refund: null });
  expect(refund).not.toHaveBeenCalled();
  const old = await make.booking(await make.user(), show, { status: 'expired', expiresAt: inHours(-1) });
  await cancel(old.id).expect(409);
  await cancel('00000000-0000-4000-8000-000000000000').expect(404);
});

test('bookings are found by reference, customer and status', async () => {
  const id = await book({ paid: true });
  await make.booking(await make.user({ name: 'Ravi', email: 'ravi@example.com' }), show, { reference: 'WAITING2' });
  const find = async (query) => (await send('get', `/bookings?${query}`).expect(200)).body.items.map((item) => item.user.name);
  expect(await find('')).toEqual(['Ravi', 'Asha Rao']);
  expect(await find('q=waiting')).toEqual(['Ravi']);
  expect(await find('q=ASHA@')).toEqual(['Asha Rao']);
  expect(await find('status=confirmed')).toEqual(['Asha Rao']);
  expect(await find('status=confirmed&q=ravi')).toEqual([]);
  await send('get', '/bookings?status=lost').expect(400);
  expect((await send('get', '/bookings?status=confirmed')).body.items[0]).toMatchObject({ id, seats: [{ label: 'A1' }] });
});

test('customers cannot list or refund bookings', async () => {
  const id = await book({ paid: true });
  await request(app).get('/api/admin/bookings').set(as('asha')).expect(403);
  await post(`/admin/bookings/${id}/cancel`).expect(403);
  expect(refund).not.toHaveBeenCalled();
});

test('a ticket lets someone in once, even when scanned twice at the same moment', async () => {
  await db.update(shows).set({ startsAt: inHours(3) });
  const id = await book({ paid: true });
  const answers = await Promise.all([send('post', `/bookings/${id}/check-in`), send('post', `/bookings/${id}/check-in`)]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(answers.find(({ status }) => status === 409).body.error.code).toBe('ALREADY_CHECKED_IN');
  // A used ticket cannot be returned for money.
  expect((await post(`/bookings/${id}/cancel`).expect(409)).body.error.code).toBe('ALREADY_CHECKED_IN');
});

test('unpaid, cancelled and too early tickets are not let in, nor can customers check in', async () => {
  const id = await book({ paid: false });
  const code = async () => (await send('post', `/bookings/${id}/check-in`).expect(409)).body.error.code;
  expect(await code()).toBe('NOT_CONFIRMED');
  const { orderId } = (await post(`/bookings/${id}/payment`)).body;
  await post('/payments/verify', demoGateway.approve(orderId)).expect(200);
  expect(await code()).toBe('TOO_EARLY');
  await post(`/admin/bookings/${id}/check-in`).expect(403);
  await cancel(id).expect(200);
  expect(await code()).toBe('NOT_CONFIRMED');
});

test('the download has every matching booking and cannot run formulas', async () => {
  const evil = await make.user({ clerkId: 'evil', name: '=HYPERLINK("http://bad.example","Click")', email: '+1@example.com' });
  await make.booking(evil, show, { reference: 'EVIL2345', status: 'confirmed', confirmedAt: new Date(), total: 40050, movieTitle: 'Tom, "Jerry"\nगाड़ी' });
  await book({ paid: false });
  const all = await send('get', '/bookings/export').expect(200);
  expect(all.headers['content-type']).toBe('text/csv; charset=utf-8');
  const [header, ...rows] = all.text.trimEnd().split('\r\n');
  expect(header).toMatch(/^Reference,Status,Booked at,Customer,Email,Movie/);
  expect(rows).toHaveLength(2);
  const { text } = await send('get', '/bookings/export?status=confirmed').expect(200);
  expect(text.split('\r\n')).toHaveLength(3);
  expect(text).toContain(`"'=HYPERLINK(""http://bad.example"",""Click"")",'+1@example.com,"Tom, ""Jerry""\nगाड़ी"`);
  expect(text).toContain('400.50');
  expect((await send('get', '/bookings/export?q=nobody')).text.trimEnd().split('\r\n')).toHaveLength(1);
  await request(app).get('/api/admin/bookings/export').set(as('asha')).expect(403);
  await request(app).get('/api/admin/bookings/export').expect(401);
});

test('a list that is too long is refused, never cut short silently', () => {
  expect(() => bookingsCsv(Array.from({ length: MAX_ROWS + 1 }))).toThrow(/more than 10,000 bookings/);
});

test('a wheelchair space is marked for the customer, for staff and in the download', async () => {
  const id = await book({ paid: true });
  await db.update(seats).set({ wheelchair: true });
  const marked = { seats: [{ label: 'A1', wheelchair: true }] };
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha')).expect(200)).body).toMatchObject(marked);
  expect((await send('get', '/bookings')).body.items[0]).toMatchObject(marked);
  expect((await send('get', '/bookings/export')).text).toContain('A1 (wheelchair space)');
});

test('the bookings of one showtime can be listed, searched and downloaded', async () => {
  const id = await book({ paid: true });
  const other = await make.show(await make.movie({ title: 'Paper Moons' }), await make.screen(await make.cinema({ name: 'Galaxy' })), inHours(9));
  await make.booking(await make.user({ name: 'Ravi', email: 'ravi@example.com' }), other, { movieTitle: 'Paper Moons' });
  const list = async (query) => (await send('get', `/bookings?${query}`).expect(200)).body.items.map((item) => item.id);
  expect(await list(`showId=${show.id}`)).toEqual([id]);
  expect(await list(`showId=${show.id}&status=confirmed&q=asha`)).toEqual([id]);
  expect(await list(`showId=${other.id}&q=asha`)).toEqual([]);
  const { text } = await send('get', `/bookings/export?showId=${other.id}`).expect(200);
  expect(text).toContain('Paper Moons');
  expect(text).not.toContain('Night Train');
  await send('get', '/bookings?showId=1').expect(400);
});

test('staff read why a customer cancelled, in the list and in the download', async () => {
  const id = await book({ paid: true });
  await post(`/bookings/${id}/cancel`, { reason: 'x'.repeat(201) }).expect(400);
  await post(`/bookings/${id}/cancel`, { reason: ' =Ill today ' }).expect(200);
  // Cancelling again changes nothing.
  await post(`/bookings/${id}/cancel`, { reason: 'Other' }).expect(200);
  expect((await send('get', '/bookings')).body.items[0]).toMatchObject({ status: 'cancelled', cancelReason: '=Ill today' });
  expect((await send('get', '/bookings/export')).text).toContain(",'=Ill today\r\n");
  const second = await book({ paid: true });
  expect((await post(`/bookings/${second}/cancel`).expect(200)).body.cancelReason).toBeNull();
});

test('refunds that did not go through are counted and listed until they are done', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const id = await book({ paid: true });
  const due = async () => [(await send('get', '/reports/stats')).body.refundsDue, (await send('get', '/bookings?refund=due').expect(200)).body.items.map((item) => item.id)];
  expect(await due()).toEqual([0, []]);
  refund.mockRejectedValueOnce(new Error('Gateway is down'));
  await cancel(id).expect(200);
  expect(await due()).toEqual([1, [id]]);
  await cancel(id).expect(200);
  expect(await due()).toEqual([0, []]);
  await send('get', '/bookings?refund=done').expect(400);
  logged.mockRestore();
});

test('bookings for the shows of one Indian day are listed and downloaded', async () => {
  const ravi = await make.user({ name: 'Ravi', email: 'ravi@example.com' });
  const starts = { BEFORE22: '2027-01-09T18:29:59Z', FIRST222: '2027-01-09T18:30:00Z', LAST2222: '2027-01-10T18:29:59Z', AFTER222: '2027-01-10T18:30:00Z' };
  for (const [reference, startsAt] of Object.entries(starts)) await make.booking(ravi, show, { reference, startsAt: new Date(startsAt) });
  const { body } = await send('get', '/bookings?date=2027-01-10&q=ravi').expect(200);
  expect(body.total).toBe(2);
  expect(body.items.map((item) => item.reference).sort()).toEqual(['FIRST222', 'LAST2222']);
  const { text } = await send('get', '/bookings/export?date=2027-01-10').expect(200);
  expect(text).toContain('LAST2222');
  expect(text).not.toContain('AFTER222');
  await send('get', '/bookings?date=10-01-2027').expect(400);
});

test('snacks still to hand over are listed until they are given', async () => {
  const user = await make.user({ name: 'Ravi', email: 'ravi@example.com' });
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  const [soon, later] = [await make.show(await make.movie(), await make.screen(await make.cinema({ name: 'Galaxy' })), inHours(2)), show];
  const add = async (reference, values, at = soon) => {
    const booking = await make.booking(user, at, { reference, ...values });
    await db.insert(bookingSnacks).values({ bookingId: booking.id, snackId: popcorn.id, name: 'Popcorn', price: 15000, quantity: 1 });
    return booking;
  };
  const [popcorn] = await db.insert(snacks).values({ name: 'Popcorn', price: 15000 }).returning();
  const first = await add('FIRST222', paid);
  await add('LATER222', paid, later);
  await add('UNPAID22', {});
  await add('CANCEL22', { status: 'cancelled' });
  await make.booking(user, soon, { reference: 'NOSNACKS', ...paid });
  const waiting = async (query = '') => (await send('get', `/bookings?snacks=waiting${query}`).expect(200)).body.items.map((item) => item.reference).sort();
  expect(await waiting()).toEqual(['FIRST222', 'LATER222']);
  expect(await waiting(`&showId=${later.id}`)).toEqual(['LATER222']);
  await send('post', `/bookings/${first.id}/give-snacks`).expect(200);
  expect(await waiting()).toEqual(['LATER222']);
  await send('get', '/bookings?snacks=given').expect(400);
});

test('cancelled bookings with a reason can be listed and downloaded', async () => {
  const user = await make.user({ name: 'Ravi', email: 'ravi@example.com' });
  await make.booking(user, show, { reference: 'REASON22', status: 'cancelled', cancelReason: 'Ill today' });
  await make.booking(user, show, { reference: 'SILENT22', status: 'cancelled' });
  const { body } = await send('get', '/bookings?reason=given').expect(200);
  expect(body.items).toMatchObject([{ reference: 'REASON22', cancelReason: 'Ill today' }]);
  const { text } = await send('get', '/bookings/export?reason=given').expect(200);
  expect(text).toContain('REASON22');
  expect(text).not.toContain('SILENT22');
  await send('get', '/bookings?reason=none').expect(400);
});

test('the list says how many bookings match and what was paid for them, on every page', async () => {
  const user = await make.user({ name: 'Meera', email: 'meera@example.com' });
  for (const [reference, status, total] of [['R1', 'confirmed', 20000], ['R2', 'confirmed', 35050], ['R3', 'cancelled', 90000]]) await make.booking(user, show, { reference, status, total, confirmedAt: new Date() });
  const sums = async (query) => {
    const { body } = await send('get', `/bookings?${query}`).expect(200);
    return [body.items.length, body.total, body.paid];
  };
  expect(await sums('limit=1&page=2')).toEqual([1, 3, 55050]);
  expect(await sums('q=R2')).toEqual([1, 1, 35050]);
  expect(await sums('status=cancelled')).toEqual([1, 1, 0]);
  expect(await sums('q=nobody')).toEqual([0, 0, 0]);
});

test('a check-in can be undone, and then the ticket works again', async () => {
  await db.update(shows).set({ startsAt: inHours(3) });
  const id = await book({ paid: true });
  const undo = () => send('post', `/bookings/${id}/undo-check-in`);
  expect((await undo().expect(409)).body.error.code).toBe('NOT_CHECKED_IN');
  await send('post', `/bookings/${id}/check-in`).expect(200);
  await post(`/admin/bookings/${id}/undo-check-in`).expect(403);
  expect((await undo().expect(200)).body).toMatchObject({ id, checkedInAt: null, status: 'confirmed' });
  expect((await send('get', '/activity')).body.items[0].action).toBe('Undid a check-in');
  await send('post', `/bookings/${id}/check-in`).expect(200);
  await send('post', '/bookings/00000000-0000-4000-8000-000000000000/undo-check-in').expect(404);
});

test('bookings are narrowed to one cinema, also in the download', async () => {
  const other = await make.cinema({ name: 'Galaxy' });
  const asha = await make.user({ name: 'Meera' });
  await make.booking(asha, show, { reference: 'ATREGAL2' });
  await make.booking(asha, await make.show(await make.movie(), await make.screen(other)), { reference: 'GALAXY22', status: 'expired' });
  const found = async (query) => (await send('get', `/bookings?${query}`).expect(200)).body.items.map((item) => item.reference);
  expect(await found(`cinemaId=${other.id}`)).toEqual(['GALAXY22']);
  expect(await found(`cinemaId=${other.id}&status=pending`)).toEqual([]);
  expect(await found('')).toHaveLength(2);
  const { text } = await send('get', `/bookings/export?cinemaId=${other.id}`).expect(200);
  expect([text.includes('GALAXY22'), text.includes('ATREGAL2')]).toEqual([true, false]);
  await send('get', '/bookings?cinemaId=regal').expect(400);
});

test('bookings are narrowed to a promo code, also in the spreadsheet', async () => {
  const user = await make.user({ clerkId: 'meera' });
  const [first, second] = await db.insert(promoCodes).values([{ code: 'SAVE20', percentOff: 20 }, { code: 'OTHER', percentOff: 10 }]).returning();
  const book = async (reference, promo, status) => make.booking(user, show, { reference, promoCodeId: promo?.id, discount: promo ? 100 : 0, status, ...(status === 'confirmed' && { confirmedAt: new Date() }) });
  await book('PAIDCODE', first, 'confirmed');
  await book('GONECODE', first, 'cancelled');
  await book('OTHERONE', second, 'confirmed');
  await book('WITHNONE', undefined, 'confirmed');
  const found = async (query) => (await send('get', `/bookings${query}`).expect(200)).body.items.map((item) => item.reference).sort();
  expect(await found('?promo=SAVE20')).toEqual(['GONECODE', 'PAIDCODE']);
  expect(await found('?promo=SAVE20&status=confirmed')).toEqual(['PAIDCODE']);
  expect(await found('?promo=NOBODY')).toEqual([]);
  expect((await found('?promo=')).length).toBe(4);
  const text = (await send('get', '/bookings/export?promo=OTHER').expect(200)).text;
  expect(text.trimEnd().split('\r\n').slice(1).map((line) => line.split(',')[0])).toEqual(['OTHERONE']);
});
test('bookings are listed with the highest total first, also in the spreadsheet', async () => {
  const user = await make.user({ clerkId: 'meera' });
  for (const [reference, total, day] of [['OLDSMALL', 100, 1], ['OLDLARGE', 900, 2], ['NEWLARGE', 900, 3], ['NEWSMALL', 500, 4]]) await make.booking(user, show, { reference, total, createdAt: new Date(Date.UTC(2026, 0, day)) });
  const sorted = ['NEWLARGE', 'OLDLARGE', 'NEWSMALL', 'OLDSMALL'];
  expect((await send('get', '/bookings?sort=total').expect(200)).body.items.map((item) => item.reference)).toEqual(sorted);
  const { text } = await send('get', '/bookings/export?sort=total').expect(200);
  expect(text.trimEnd().split('\r\n').slice(1).map((line) => line.split(',')[0])).toEqual(sorted);
  await send('get', '/bookings?sort=price').expect(400);
});
