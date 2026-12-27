import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { factories } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const app = testApp({ db });
const save = (text) => adminClient(app)('put', '/notice', { text });
const seen = async () => (await request(app).get('/api/notice').expect(200)).body;
afterAll(() => pool.end());
beforeEach(async () => {
  await reset();
  await factories(db).user({ clerkId: 'boss', role: 'admin' });
});

test('the announcement is replaced, seen by visitors and removed by an empty text', async () => {
  expect(await seen()).toEqual({ text: '' });
  await save('Closed on Friday').expect(200);
  await Promise.all([save('  Open again  ').expect(200), save('  Open again  ').expect(200)]);
  expect(await seen()).toEqual({ text: 'Open again' });
  await save(' ').expect(200);
  expect(await seen()).toEqual({ text: '' });
});

test('only administrators can announce something, in at most 200 characters', async () => {
  await request(app).put('/api/admin/notice').send({ text: 'Hello' }).expect(401);
  await request(app).put('/api/admin/notice').set(as('asha')).send({ text: 'Hello' }).expect(403);
  await save('x'.repeat(201)).expect(400);
  expect(await seen()).toEqual({ text: '' });
});
