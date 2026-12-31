import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { messages, reviews } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let boss;
beforeEach(async () => {
  await reset();
  boss = await make.user({ clerkId: 'boss', role: 'admin', name: 'Boss', email: 'boss@example.com' });
});

const setRole = (user, role) => send('patch', `/users/${user.id}`, { role });

test('users are listed with administrators first and can be found by name or email', async () => {
  await make.user({ name: 'Ravi', email: 'ravi@example.com' });
  await make.user({ name: 'Meera', email: 'm_1@example.com' });
  const names = async (q) => (await send('get', `/users?q=${q}`).expect(200)).body.items.map((user) => user.name);
  expect((await names(''))[0]).toBe('Boss');
  expect(await names('RAV')).toEqual(['Ravi']);
  expect(await names('m_1')).toEqual(['Meera']);
  expect((await send('get', '/users')).body.items[0]).not.toHaveProperty('clerkId');
});

test('a promoted user gains access at once and a demoted one loses it', async () => {
  const ravi = await make.user({ clerkId: 'ravi' });
  const visit = () => request(app).get('/api/admin/users').set(as('ravi'));
  await visit().expect(403);
  await setRole(ravi, 'admin').expect(200);
  await visit().expect(200);
  await setRole(ravi, 'user').expect(200);
  await visit().expect(403);
});

test('the last administrator cannot be demoted', async () => {
  const { body } = await setRole(boss, 'user').expect(409);
  expect(body.error.code).toBe('LAST_ADMIN');
  await setRole(boss, 'admin').expect(200);
  await send('get', '/users').expect(200);
});

test('two administrators removing each other at once leave one', async () => {
  const other = await make.user({ clerkId: 'other', role: 'admin' });
  const demote = (by, user) => request(app).patch(`/api/admin/users/${user.id}`).set(as(by)).send({ role: 'user' });
  const statuses = (await Promise.all([demote('boss', other), demote('other', boss)])).map((response) => response.status);
  expect(statuses).toContain(200);
  const { body } = await send('get', '/users').then((response) => (response.status === 200 ? response : request(app).get('/api/admin/users').set(as('other'))));
  expect(body.items.filter((user) => user.role === 'admin')).toHaveLength(1);
});

test('unknown users, roles and fields are refused', async () => {
  await setRole({ id: '00000000-0000-4000-8000-000000000000' }, 'admin').expect(404);
  await setRole(boss, 'owner').expect(400);
  await send('patch', `/users/${boss.id}`, { role: 'admin', email: 'x@example.com' }).expect(400);
});

test('customers cannot promote themselves', async () => {
  const ravi = await make.user({ clerkId: 'ravi' });
  await request(app).patch(`/api/admin/users/${ravi.id}`).set(as('ravi')).send({ role: 'admin' }).expect(403);
});

test('one customer is shown with what they paid, their bookings and their messages', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const other = await make.user({ clerkId: 'ravi', name: 'Ravi' });
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()));
  const day = (number) => new Date(Date.UTC(2026, 0, number));
  const confirmed = { status: 'confirmed', confirmedAt: new Date() };
  await make.booking(asha, show, { ...confirmed, total: 20000, reference: 'FIRST', createdAt: day(1) });
  await make.booking(asha, show, { ...confirmed, total: 30050, reference: 'SECOND', createdAt: day(2) });
  await make.booking(asha, show, { status: 'cancelled', total: 99900, reference: 'THIRD', createdAt: day(3) });
  await make.booking(other, show, { ...confirmed, total: 77700 });
  await db.insert(messages).values([{ userId: asha.id, text: 'Is there parking?' }, { userId: other.id, text: 'Not hers' }]);

  const { body } = await send('get', `/users/${asha.id}`).expect(200);
  expect(body).toMatchObject({ name: 'Asha', role: 'user', spent: 50050, paidBookings: 2, bookings: { total: 3 }, messages: { total: 1, items: [{ text: 'Is there parking?', answer: null }] } });
  expect(body.bookings.items.map((booking) => booking.reference)).toEqual(['THIRD', 'SECOND', 'FIRST']);
  expect(body).not.toHaveProperty('clerkId');
  expect((await send('get', `/users/${boss.id}`).expect(200)).body).toMatchObject({ spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [] } });

  await send('get', '/users/00000000-0000-4000-8000-000000000000').expect(404);
  await send('get', '/users/x').expect(400);
  await request(app).get(`/api/admin/users/${asha.id}`).set(as('asha')).expect(403);
});

test('a blocked customer keeps tickets and help, but cannot book, review or vote', async () => {
  const ravi = await make.user({ clerkId: 'ravi', name: 'Ravi' });
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  const [first, second] = await make.seats(screen, [{ row: 'A', number: 1 }, { row: 'A', number: 2 }]);
  const show = await make.show(film, screen);
  const [review] = await db.insert(reviews).values({ movieId: film.id, userId: (await make.user()).id, rating: 4 }).returning();
  const by = (method, path, body) => request(app)[method](`/api${path}`).set(as('ravi')).send(body);
  const block = (user, blocked) => send('put', `/users/${user.id}/blocked`, { blocked });
  const ticket = (await by('post', '/bookings', { showId: show.id, seatIds: [first.id] }).expect(201)).body.id;

  expect((await block(ravi, true).expect(200)).body).toMatchObject({ name: 'Ravi', blockedAt: expect.any(String) });
  for (const [method, path, body] of [
    ['post', '/bookings', { showId: show.id, seatIds: [second.id] }],
    ['put', `/movies/${film.id}/review`, { rating: 1, text: 'Spam' }],
    ['put', `/reviews/${review.id}/helpful`],
    ['post', `/reviews/${review.id}/report`, { reason: 'spam' }],
  ]) expect((await by(method, path, body).expect(403)).body.error.code).toBe('ACCOUNT_BLOCKED');
  await by('get', `/bookings/${ticket}`).expect(200);
  await by('post', `/bookings/${ticket}/payment`).expect(200);
  await by('post', '/messages', { text: 'Why?' }).expect(201);

  await block(ravi, false).expect(200);
  await by('post', '/bookings', { showId: show.id, seatIds: [second.id] }).expect(201);
  expect((await send('get', '/activity')).body.items.map(({ action, subject }) => [action, subject])).toEqual([['Unblocked a customer', 'Ravi'], ['Blocked a customer', 'Ravi']]);
});

test('administrators cannot be blocked, and becoming one ends a block', async () => {
  const block = (id) => send('put', `/users/${id}/blocked`, { blocked: true });
  expect((await block(boss.id).expect(409)).body.error.code).toBe('IS_ADMIN');
  await block('00000000-0000-4000-8000-000000000000').expect(404);
  const ravi = await make.user({ clerkId: 'ravi' });
  await block(ravi.id).expect(200);
  expect((await setRole(ravi, 'admin').expect(200)).body.blockedAt).toBeNull();
  await setRole(ravi, 'user').expect(200);
  await request(app).put(`/api/admin/users/${ravi.id}/blocked`).set(as('ravi')).send({ blocked: false }).expect(403);
});

test('the list can show only administrators or only blocked customers, together with a search', async () => {
  const ravi = await make.user({ name: 'Ravi', email: 'ravi@example.com' });
  await make.user({ name: 'Meera', email: 'meera@example.com' });
  await send('put', `/users/${ravi.id}/blocked`, { blocked: true }).expect(200);
  const names = async (query) => {
    const { body } = await send('get', `/users?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map((user) => user.name);
  };
  expect(await names('group=admins')).toEqual(['Boss']);
  expect(await names('group=blocked')).toEqual(['Ravi']);
  expect(await names('group=blocked&q=meera')).toEqual([]);
  await send('get', '/users?group=others').expect(400);
});

test('customers can be sorted by what they paid, without refunded and unpaid bookings', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()));
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  const ravi = await make.user({ name: 'Ravi' });
  const meera = await make.user({ name: 'Meera' });
  await make.user({ name: 'New' });
  await make.booking(ravi, show, { ...paid, total: 20000 });
  await make.booking(ravi, show, { ...paid, total: 25000 });
  await make.booking(ravi, show, { status: 'cancelled', total: 90000 });
  await make.booking(meera, show, { ...paid, total: 50000 });
  await make.booking(meera, show, { total: 90000 });
  const seen = async (query) => {
    const { body } = await send('get', `/users?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ name, spent }) => [name, spent]);
  };
  expect(await seen('sort=spent')).toEqual([['Meera', 50000], ['Ravi', 45000], ['New', 0], ['Boss', 0]]);
  expect((await seen(''))[0]).toEqual(['Boss', 0]);
  expect(await seen('sort=spent&q=rav')).toEqual([['Ravi', 45000]]);
  await send('get', '/users?sort=email').expect(400);
});

test('the page of a customer has only the reviews they wrote, the latest first', async () => {
  const asha = await make.user({ name: 'Asha' });
  const ravi = await make.user({ name: 'Ravi' });
  const [train, moons] = [await make.movie(), await make.movie({ title: 'Paper Moons' })];
  await db.insert(reviews).values([
    { movieId: train.id, userId: asha.id, rating: 2, text: 'Too loud', createdAt: inHours(-5) },
    { movieId: moons.id, userId: asha.id, rating: 5 },
    { movieId: train.id, userId: ravi.id, rating: 1, text: 'Awful' },
  ]);
  const { body } = await send('get', `/users/${asha.id}`).expect(200);
  expect(body.reviews.total).toBe(2);
  expect(body.reviews.items.map(({ movie, rating, text }) => [movie.title, rating, text])).toEqual([['Paper Moons', 5, ''], ['Night Train', 2, 'Too loud']]);
});

test('the newest users can come first, whatever their role', async () => {
  await make.user({ name: 'Old', createdAt: new Date('2026-01-05T10:00:00Z') });
  await make.user({ name: 'Ravi', createdAt: new Date(Date.now() + 60_000) });
  const names = async (query) => (await send('get', `/users?${query}`).expect(200)).body.items.map(({ name }) => name);
  expect(await names('sort=newest')).toEqual(['Ravi', 'Boss', 'Old']);
  expect(await names('')).toEqual(['Boss', 'Ravi', 'Old']);
});

test('a note about a customer is only for administrators and the own data of the customer', async () => {
  const ravi = await make.user({ clerkId: 'ravi', name: 'ravi' });
  const save = (note, id = ravi.id) => send('put', `/users/${id}/note`, { note });
  const own = async (path) => (await request(app).get(`/api/me${path}`).set(as('ravi')).expect(200)).body;
  expect((await send('get', `/users/${ravi.id}`)).body.staffNote).toBeNull();
  await save(' Prefers\nthe aisle ').expect(200);
  expect((await send('get', `/users/${ravi.id}`)).body.staffNote).toBe('Prefers\nthe aisle');
  expect(await own('')).not.toHaveProperty('staffNote');
  expect((await own('/data')).profile.staffNote).toBe('Prefers\nthe aisle');
  await request(app).put(`/api/admin/users/${ravi.id}/note`).set(as('ravi')).send({ note: 'Best customer' }).expect(403);
  await save('x'.repeat(1001)).expect(400);
  await save('Nobody', '00000000-0000-4000-8000-000000000000').expect(404);
  await save('  ').expect(200);
  expect((await send('get', `/users/${ravi.id}`)).body.staffNote).toBeNull();
  expect((await send('get', '/activity')).body.items.map(({ action, subject }) => [action, subject])).toEqual([['Removed the note about a customer', 'ravi'], ['Changed the note about a customer', 'ravi']]);
});

test('cancelled bookings count for a customer only when they were paid and the show went on', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const screen = await make.screen(await make.cinema());
  const film = await make.movie();
  const show = await make.show(film, screen);
  const withdrawn = await make.show(film, await make.screen(await make.cinema()), undefined, { cancelledAt: new Date() });
  const paid = { confirmedAt: new Date() };
  for (const [customer, on, values] of [
    [asha, show, { ...paid, status: 'cancelled' }],
    [asha, show, { ...paid, status: 'cancelled' }],
    [asha, show, { ...paid, status: 'confirmed' }],
    [asha, show, { status: 'cancelled' }],
    [asha, show, { status: 'expired' }],
    [asha, withdrawn, { ...paid, status: 'cancelled' }],
    [boss, show, { ...paid, status: 'cancelled' }],
  ]) await make.booking(customer, on, values);
  expect((await send('get', `/users/${asha.id}`).expect(200)).body).toMatchObject({ paidBookings: 1, cancelledBookings: 2 });
});

test('customers without a paid booking can be listed', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()));
  const person = (name) => make.user({ clerkId: name, name, email: `${name}@example.com` });
  const [paid, refunded, waiting] = [await person('paid'), await person('refunded'), await person('waiting')];
  await person('new');
  await make.booking(paid, show, { reference: 'P1', status: 'confirmed', confirmedAt: new Date() });
  await make.booking(refunded, show, { reference: 'P2', status: 'cancelled', confirmedAt: new Date() });
  await make.booking(waiting, show, { reference: 'P3' });
  const { body } = await send('get', '/users?group=unpaid').expect(200);
  const names = body.items.map(({ name }) => name);
  expect(names).toEqual(expect.arrayContaining(['refunded', 'waiting', 'new']));
  expect(names).not.toContain('paid');
  expect(body.items.every(({ role }) => role === 'user')).toBe(true);
  expect(body.total).toBe(names.length);
});

test('the same users can be downloaded, by administrators only', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()));
  const joined = new Date('2027-01-10T13:00:00Z');
  const ravi = await make.user({ clerkId: 'ravi', name: '=1+1', email: 'ravi@example.com', createdAt: joined });
  await make.user({ name: 'Meera', email: 'meera@example.com', createdAt: joined, blockedAt: new Date() });
  await make.booking(ravi, show, { status: 'confirmed', confirmedAt: new Date(), total: 40050 });
  const download = async (query = '') => (await send('get', `/users/export${query}`).expect(200)).text.trimEnd().split('\r\n');
  const [header, first, ...rest] = await download();
  expect(header).toBe('Name,Email,Role,Paid (INR),Joined');
  expect(first).toMatch(/^Boss,boss@example.com,Administrator,0.00,/);
  expect(rest).toHaveLength(2);
  expect((await download('?sort=spent'))[1]).toBe("'=1+1,ravi@example.com,Customer,400.50,2027-01-10 18:30");
  expect(await download('?group=blocked&q=meera')).toEqual([header, 'Meera,meera@example.com,Blocked customer,0.00,2027-01-10 18:30']);
  await send('get', '/users/export?page=2').expect(400);
  await request(app).get('/api/admin/users/export').set(as('ravi')).expect(403);
});

test('staff find customers whose last show was more than 90 days ago', async () => {
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  const day = 24;
  const shows = {};
  for (const days of [-200, -91, -89, 5]) shows[days] = await make.show(film, screen, inHours(days * day));
  const customer = async (name, days, values) => {
    const user = await make.user({ name, ...values });
    for (const at of days) await make.booking(user, shows[at], { status: 'confirmed', confirmedAt: new Date() });
    return user;
  };
  await customer('Gone', [-200, -91]);
  await customer('Back', [-200, -89]);
  await customer('Coming', [-200, 5]);
  await customer('Never came', []);
  await customer('Staff', [-200], { role: 'admin' });
  // A booking that was cancelled since is no visit.
  await make.booking(await customer('Changed plans', [-91]), shows[5], { status: 'cancelled' });
  const { body } = await send('get', '/users?group=lapsed').expect(200);
  expect(body.items.map(({ name }) => name).sort()).toEqual(['Changed plans', 'Gone']);
  expect(body.total).toBe(2);
});
test('staff see how often a customer paid but did not come', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  const [over, before, running, coming] = [await make.show(film, screen, inHours(-30)), await make.show(film, screen, inHours(-60)), await make.show(film, screen, inHours(-1)), await make.show(film, screen, inHours(5))];
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  for (const show of [over, running, coming]) await make.booking(asha, show, paid);
  await make.booking(asha, before, { ...paid, checkedInAt: new Date() });
  await make.booking(asha, over, { status: 'cancelled' });
  await make.booking(await make.user(), over, paid);
  expect((await send('get', `/users/${asha.id}`).expect(200)).body).toMatchObject({ paidBookings: 4, missedBookings: 1 });
});
test('staff list customers who paid at least twice without coming', async () => {
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  const shows = [await make.show(film, screen, inHours(-30)), await make.show(film, screen, inHours(-60)), await make.show(film, screen, inHours(5))];
  const customer = async (name, bookings, values) => {
    const user = await make.user({ name, email: `${name.toLowerCase()}@example.com`, ...values });
    for (const [show, changes] of bookings) await make.booking(user, show, { status: 'confirmed', confirmedAt: new Date(), ...changes });
  };
  const [first, second, coming] = shows;
  await customer('Twice', [[first], [second]]);
  await customer('Once', [[first], [second, { checkedInAt: new Date() }], [coming]]);
  await customer('Cancelled', [[first], [second, { status: 'cancelled' }]]);
  await customer('Staff', [[first], [second]], { role: 'admin' });
  const { body } = await send('get', '/users?group=missed').expect(200);
  expect(body).toMatchObject({ total: 1, items: [{ name: 'Twice' }] });
  const { text } = await send('get', '/users/export?group=missed').expect(200);
  expect(text.trimEnd().split('\r\n')).toHaveLength(2);
});
test('staff see the last and the next show of a customer', async () => {
  const asha = await make.user({ clerkId: 'asha' });
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  const at = (hours) => make.show(film, screen, inHours(hours));
  const times = async () => {
    const { lastShowAt, nextShowAt } = (await send('get', `/users/${asha.id}`).expect(200)).body;
    return [lastShowAt, nextShowAt];
  };
  await make.booking(asha, await at(-5), { status: 'cancelled' });
  expect(await times()).toEqual([null, null]);
  const [last, next] = [await at(-20), await at(20)];
  for (const show of [await at(-50), last, next, await at(40)]) await make.booking(asha, show, { status: 'confirmed', confirmedAt: new Date() });
  expect(await times()).toEqual([last.startsAt.toISOString(), next.startsAt.toISOString()]);
});
test('users are listed from A to Z whatever their role, also in the spreadsheet', async () => {
  for (const name of ['Zoya', 'Asha', 'Meera']) await make.user({ name });
  const sorted = ['Asha', 'Boss', 'Meera', 'Zoya'];
  expect((await send('get', '/users?sort=name').expect(200)).body.items.map(({ name }) => name)).toEqual(sorted);
  const { text } = await send('get', '/users/export?sort=name').expect(200);
  expect(text.trimEnd().split('\r\n').slice(1).map((line) => line.split(',')[0])).toEqual(sorted);
});
test('customers who joined in the last 7 days are listed, as many as the overview counts', async () => {
  await make.user({ name: 'Early', createdAt: inHours(-7 * 24 - 1) });
  await make.user({ name: 'Late', createdAt: inHours(-7 * 24 + 1) });
  await make.user({ name: 'Today' });
  await make.user({ name: 'Helper', role: 'admin' });
  const { body } = await send('get', '/users?group=new').expect(200);
  expect(body.items.map(({ name }) => name)).toEqual(['Today', 'Late']);
  expect((await send('get', '/reports/stats').expect(200)).body.week.customers).toBe(body.total);
});
