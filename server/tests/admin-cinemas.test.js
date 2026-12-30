import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
});
afterAll(() => pool.end());

const input = { name: 'Regal', city: 'Cuttack', address: '2 River Road' };

test('a cinema can be added, changed and listed with its screens', async () => {
  const { body: cinema } = await send('post', '/cinemas', input).expect(201);
  await make.screen(cinema);
  await send('patch', `/cinemas/${cinema.id}`, { name: 'Regal Riverside' }).expect(200);
  const { body } = await send('get', '/cinemas').expect(200);
  expect(body.items).toMatchObject([{ ...input, name: 'Regal Riverside', screens: [{ name: 'Screen 1' }] }]);
});

test('incomplete, unknown and empty input is refused', async () => {
  await send('post', '/cinemas', { ...input, city: '  ' }).expect(400);
  await send('post', '/cinemas', { ...input, owner: 'x' }).expect(400);
  const cinema = await make.cinema();
  await send('patch', `/cinemas/${cinema.id}`, {}).expect(400);
  await send('get', '/cinemas/00000000-0000-4000-8000-000000000000').expect(404);
});

test('an empty cinema is deleted; one with screens is archived and stops selling', async () => {
  const empty = await make.cinema();
  const used = await make.cinema();
  const movie = await make.movie();
  await make.show(movie, await make.screen(used));
  expect((await send('delete', `/cinemas/${empty.id}`).expect(200)).body.result).toBe('deleted');
  expect((await send('delete', `/cinemas/${used.id}`).expect(200)).body.result).toBe('archived');
  expect((await request(app).get(`/api/movies/${movie.id}/shows`)).body.items).toEqual([]);
});

test('customers are refused', async () => {
  await request(app).post('/api/admin/cinemas').set(as('customer')).send(input).expect(403);
});

test('facilities are saved, seen by customers and kept when something else changes', async () => {
  const { body: cinema } = await send('post', '/cinemas', { ...input, facilities: ['lift', 'parking'] }).expect(201);
  await send('patch', `/cinemas/${cinema.id}`, { name: 'Regal East' }).expect(200);
  expect((await request(app).get(`/api/cinemas/${cinema.id}`).expect(200)).body.facilities).toEqual(['lift', 'parking']);
  expect((await send('patch', `/cinemas/${cinema.id}`, { facilities: [] }).expect(200)).body.facilities).toEqual([]);
  expect((await send('post', '/cinemas', input).expect(201)).body.facilities).toEqual([]);
  for (const facilities of [['pool'], ['lift', 'lift'], 'lift']) await send('patch', `/cinemas/${cinema.id}`, { facilities }).expect(400);
});

test('a message about a cinema is seen there and before booking, until it is removed', async () => {
  const { body: cinema } = await send('post', '/cinemas', { ...input, notice: ' The car park is closed ' }).expect(201);
  const show = await make.show(await make.movie(), await make.screen(cinema));
  const seen = async () => [(await request(app).get(`/api/cinemas/${cinema.id}`)).body.notice, (await request(app).get(`/api/shows/${show.id}`)).body.cinema.notice];
  expect(await seen()).toEqual(['The car park is closed', 'The car park is closed']);
  await send('patch', `/cinemas/${cinema.id}`, { city: 'Puri' }).expect(200);
  expect(await seen()).toEqual(['The car park is closed', 'The car park is closed']);
  await send('patch', `/cinemas/${cinema.id}`, { notice: ' ' }).expect(200);
  expect(await seen()).toEqual([null, null]);
  await send('patch', `/cinemas/${cinema.id}`, { notice: 'x'.repeat(201) }).expect(400);
});

test('the phone number of a cinema is optional, but must be a number', async () => {
  const { body: cinema } = await send('post', '/cinemas', { ...input, phone: ' +91 (674) 123-4567 ' }).expect(201);
  const seen = async () => (await request(app).get(`/api/cinemas/${cinema.id}`)).body.phone;
  expect(await seen()).toBe('+91 (674) 123-4567');
  for (const phone of ['call us', '123', '1'.repeat(21)]) await send('patch', `/cinemas/${cinema.id}`, { phone }).expect(400);
  await send('patch', `/cinemas/${cinema.id}`, { phone: '' }).expect(200);
  expect(await seen()).toBeNull();
});

test('each screen says how many seats it has, also when it has none', async () => {
  const cinema = await make.cinema();
  const big = await make.screen(cinema, { name: 'Big' });
  const small = await make.screen(cinema, { name: 'Small' });
  await make.screen(cinema, { name: 'Empty' });
  await make.seats(big, [1, 2, 3].map((number) => ({ row: 'A', number, outOfOrder: number === 3 })));
  await make.seats(small, [{ row: 'A', number: 1 }]);
  const { body } = await send('get', '/cinemas').expect(200);
  expect(Object.fromEntries(body.items[0].screens.map(({ name, seatCount }) => [name, seatCount]))).toEqual({ Big: 3, Small: 1, Empty: 0 });
});

test('each cinema says when its last planned showtime is', async () => {
  const [busy, empty] = [await make.cinema({ name: 'Busy' }), await make.cinema({ name: 'Empty' })];
  const [movie, one, two, other] = [await make.movie(), await make.screen(busy), await make.screen(busy, { name: 'Screen 2' }), await make.screen(empty)];
  await make.show(movie, one, inHours(5));
  const last = await make.show(movie, two, inHours(50));
  await make.show(movie, one, inHours(80), { cancelledAt: new Date() });
  await make.show(movie, other, inHours(-5));
  const { body } = await send('get', '/cinemas').expect(200);
  expect(body.items.map(({ name, lastShowAt }) => [name, lastShowAt])).toEqual([['Busy', last.startsAt.toISOString()], ['Empty', null]]);
});
