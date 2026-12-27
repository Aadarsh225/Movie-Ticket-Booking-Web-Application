import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { movies } from '../src/db/schema.js';
import { factories } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());
beforeEach(reset);

const call = (method, path = '', customer = 'asha') => request(app)[method](`/api/watchlist${path}`).set(as(customer));
const titles = async (customer) => (await call('get', '', customer).expect(200)).body.items.map((movie) => movie.title);

test('films are saved once, newest first, and only for the customer who saved them', async () => {
  const first = await make.movie({ title: 'First' });
  const second = await make.movie({ title: 'Second' });
  await call('put', `/${first.id}`).expect(200);
  await Promise.all([1, 2, 3].map(() => call('put', `/${second.id}`).expect(200)));
  expect(await titles()).toEqual(['Second', 'First']);
  expect((await call('get', `/${first.id}`)).body).toEqual({ saved: true });
  expect((await call('get', `/${first.id}`, 'ravi')).body).toEqual({ saved: false });
  // Ravi cannot remove what Asha saved.
  await call('delete', `/${first.id}`, 'ravi').expect(200);
  expect(await titles('ravi')).toEqual([]);
  await call('delete', `/${second.id}`).expect(200);
  expect(await titles()).toEqual(['First']);
});

test('hidden films disappear until they are shown again, and cannot be added', async () => {
  const movie = await make.movie({ title: 'Now and then' });
  await call('put', `/${movie.id}`).expect(200);
  const show = (isActive) => db.update(movies).set({ isActive }).where(eq(movies.id, movie.id));
  await show(false);
  expect((await call('get').expect(200)).body).toMatchObject({ items: [], total: 0 });
  await call('put', `/${movie.id}`, 'ravi').expect(404);
  await show(true);
  expect(await titles()).toEqual(['Now and then']);
  await call('put', `/${randomUUID()}`).expect(404);
  await request(app).get('/api/watchlist').expect(401);
});
