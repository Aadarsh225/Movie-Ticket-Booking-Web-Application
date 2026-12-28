import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { notice } from '../src/db/schema.js';
import { indianDate } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const app = testApp({ db });
const save = (text, lastDay) => adminClient(app)('put', '/notice', { text, lastDay });
const seen = async () => (await request(app).get('/api/notice').expect(200)).body;
afterAll(() => pool.end());
beforeEach(async () => {
  await reset();
  await factories(db).user({ clerkId: 'boss', role: 'admin' });
});

test('the announcement is replaced, seen by visitors and removed by an empty text', async () => {
  expect(await seen()).toEqual({ text: '', lastDay: null });
  await save('Closed on Friday').expect(200);
  await Promise.all([save('  Open again  ').expect(200), save('  Open again  ').expect(200)]);
  expect(await seen()).toEqual({ text: 'Open again', lastDay: null });
  await save(' ').expect(200);
  expect(await seen()).toEqual({ text: '', lastDay: null });
});

test('only administrators can announce something, in at most 200 characters', async () => {
  await request(app).put('/api/admin/notice').send({ text: 'Hello' }).expect(401);
  await request(app).put('/api/admin/notice').set(as('asha')).send({ text: 'Hello' }).expect(403);
  await save('x'.repeat(201)).expect(400);
  expect(await seen()).toEqual({ text: '', lastDay: null });
});

test('an announcement ends after its last Indian day', async () => {
  const today = indianDate();
  await save('Closed today', today).expect(200);
  expect(await seen()).toEqual({ text: 'Closed today', lastDay: today });
  await db.update(notice).set({ lastDay: indianDate(inHours(-24)) });
  expect(await seen()).toEqual({ text: '', lastDay: null });

  // A new one without an end does not inherit the old day.
  await save('Open').expect(200);
  expect(await seen()).toEqual({ text: 'Open', lastDay: null });
  for (const bad of [indianDate(inHours(-24)), 'soon', '']) await save('Late', bad).expect(400);
});
