import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { factories } from './factories.js';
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
