import { readdirSync, readFileSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { activity } from '../src/db/schema.js';
import { actions } from '../src/middleware/activity.js';
import { activityCsv, MAX_ROWS } from '../src/services/admin/export.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin', name: 'Boss', email: 'boss@example.com' });
});

const cinema = { name: 'Regal', city: 'Cuttack', address: '2 River Road' };
const log = async () => (await send('get', '/activity').expect(200)).body.items.map(({ action, subject }) => [action, subject]);

test('changes are listed with who, what and about which thing, even after it is gone', async () => {
  const { id } = (await send('post', '/cinemas', cinema).expect(201)).body;
  await send('patch', `/cinemas/${id}`, { name: 'Regal East' }).expect(200);
  await send('delete', `/cinemas/${id}`).expect(200);
  expect(await log()).toEqual([
    ['Deleted a cinema', 'Regal East'],
    ['Changed a cinema', 'Regal'],
    ['Added a cinema', 'Regal'],
  ]);
  expect((await send('get', '/activity')).body).toMatchObject({ total: 3, items: [{ user: { name: 'Boss', email: 'boss@example.com' } }, {}, {}] });
});

test('each kind of thing is named', async () => {
  const screen = await make.screen(await make.cinema());
  await make.seats(screen, [{ row: 'A', number: 1 }]);
  const show = await make.show(await make.movie(), screen, new Date('2099-01-10T13:00:00Z'));
  const ravi = await make.user({ clerkId: 'ravi', name: 'Ravi' });
  const booking = await make.booking(ravi, await make.show(await make.movie(), screen, inHours(1)), { status: 'confirmed', confirmedAt: new Date(), reference: 'ABCD2345' });
  await send('delete', `/cinemas/${screen.cinemaId}`).expect(200);
  await send('patch', `/screens/${screen.id}`, { name: 'Gold' }).expect(200);
  await send('post', `/shows/${show.id}/cancel`).expect(200);
  await send('post', `/bookings/${booking.id}/check-in`).expect(200);
  await send('patch', `/users/${ravi.id}`, { role: 'admin' }).expect(200);
  await send('patch', `/users/${ravi.id}`, { role: 'user' }).expect(200);
  await send('put', '/notice', { text: 'Closed on Monday' }).expect(200);
  await send('put', '/notice', { text: '' }).expect(200);
  expect((await log()).reverse()).toEqual([
    ['Closed a cinema', 'Regal'],
    ['Changed a screen', 'Regal, Screen 1'],
    ['Cancelled a showtime', expect.stringMatching(/^Night Train, 10 Jan 2099, 6:30\spm$/)],
    ['Checked a ticket in', 'ABCD2345'],
    ['Made someone an administrator', 'Ravi'],
    ['Took away administrator rights', 'Ravi'],
    ['Changed the announcement', 'Closed on Monday'],
    ['Removed the announcement', null],
  ]);
});

test('refused changes and visits are not recorded, and customers cannot read the list', async () => {
  await send('post', '/cinemas', { ...cinema, city: '' }).expect(400);
  await send('patch', '/cinemas/00000000-0000-4000-8000-000000000000', { name: 'X' }).expect(404);
  await send('get', '/cinemas').expect(200);
  await request(app).post('/api/admin/cinemas').set(as('asha')).send(cinema).expect(403);
  await request(app).get('/api/admin/activity').set(as('asha')).expect(403);
  expect(await log()).toEqual([]);
});

test('a change still succeeds when it cannot be recorded', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { id } = await make.cinema();
  const insert = vi.spyOn(db, 'insert').mockImplementation(() => {
    throw new Error('no space');
  });
  expect((await send('patch', `/cinemas/${id}`, { name: 'Regal East' }).expect(200)).body.name).toBe('Regal East');
  expect(quiet).toHaveBeenCalledWith('Activity not recorded:', 'no space');
  insert.mockRestore();
  quiet.mockRestore();
});

test('every admin route that changes something has a description', () => {
  const folder = new URL('../src/routes/admin/', import.meta.url);
  const routes = readdirSync(folder).flatMap((file) =>
    [...readFileSync(new URL(file, folder), 'utf8').matchAll(/router\.(post|put|patch|delete)\('([^']+)'/g)].map(([, method, path]) => `${method.toUpperCase()} /${file.replace('.js', '')}${path === '/' ? '' : path}`),
  );
  expect(routes.sort()).toEqual(Object.keys(actions).sort());
});

test('the list can be searched by change, thing and administrator', async () => {
  await send('post', '/cinemas', cinema).expect(201);
  await send('put', '/notice', { text: 'Open 100% of the day' }).expect(200);
  const found = async (q) => {
    const { body } = await send('get', `/activity?${new URLSearchParams({ q })}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ action }) => action);
  };
  expect(await found('regal')).toEqual(['Added a cinema']);
  expect(await found('announcement')).toEqual(['Changed the announcement']);
  expect(await found('boss@')).toHaveLength(2);
  // Signs have no special meaning.
  expect(await found('%')).toEqual(['Changed the announcement']);
  expect(await found('nobody')).toEqual([]);
});

test('the list can be narrowed to one Indian day, together with a search', async () => {
  const { id: userId } = await make.user({ name: 'Second', role: 'admin' });
  const at = (subject, time) => ({ userId, action: 'Changed a cinema', subject, createdAt: new Date(time) });
  await db.insert(activity).values([at('Before', '2027-01-09T18:29:59Z'), at('First', '2027-01-09T18:30:00Z'), at('Last', '2027-01-10T18:29:59Z'), at('After', '2027-01-10T18:30:00Z')]);
  const on = async (query) => {
    const { body } = await send('get', `/activity?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ subject }) => subject);
  };
  expect(await on('date=2027-01-10')).toEqual(['Last', 'First']);
  expect(await on('date=2027-01-10&q=first')).toEqual(['First']);
  expect(await on('date=2027-02-10')).toEqual([]);
  await send('get', '/activity?date=today').expect(400);
});

test('the same changes can be downloaded, whole and safe to open', async () => {
  const { id: userId } = await make.user({ name: 'Second', email: 'second@example.com', role: 'admin' });
  const at = (subject, day) => ({ userId, action: 'Changed a cinema', subject, createdAt: new Date(`2027-01-${day}T13:00:00Z`) });
  await db.insert(activity).values([...Array.from({ length: 25 }, () => at('Regal', '09')), at('=1+1', '10'), at(null, '11')]);
  const download = async (query = '') => (await send('get', `/activity/export${query}`).expect(200)).text.trimEnd().split('\r\n');
  expect(await download()).toHaveLength(28);
  expect(await download('?date=2027-01-10&q=second')).toEqual(['Time,Administrator,Email,Change,About', "2027-01-10 18:30,Second,second@example.com,Changed a cinema,'=1+1"]);
  expect((await download('?date=2027-01-11'))[1]).toMatch(/,Changed a cinema,$/);
  await send('get', '/activity/export?page=2').expect(400);
  await request(app).get('/api/admin/activity/export').set(as('asha')).expect(403);
  expect(() => activityCsv(Array.from({ length: MAX_ROWS + 1 }))).toThrow(/more than 10,000 changes/);
});
