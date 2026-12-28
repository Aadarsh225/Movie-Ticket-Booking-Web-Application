import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { factories } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

beforeEach(async () => {
  await reset();
  await factories(db).user({ clerkId: 'boss', role: 'admin' });
});

const parking = { question: 'Is there parking?', answer: 'Yes, behind the cinema.' };
const visible = async () => (await request(app).get('/api/questions').expect(200)).body.items;

test('staff write questions that everyone reads in the same order', async () => {
  expect(await visible()).toEqual([]);
  const { body: first } = await send('post', '/questions', parking).expect(201);
  await send('post', '/questions', { question: ' Can I bring food? ', answer: 'No.' }).expect(201);
  await send('patch', `/questions/${first.id}`, { answer: 'Yes,\nand it is free.' }).expect(200);
  expect(await visible()).toMatchObject([{ id: first.id, question: 'Is there parking?', answer: 'Yes,\nand it is free.' }, { question: 'Can I bring food?' }]);

  await send('delete', `/questions/${first.id}`).expect(200);
  expect(await visible()).toHaveLength(1);
  const log = (await send('get', '/activity')).body.items.map(({ action, subject }) => [action, subject]);
  expect(log[0]).toEqual(['Deleted a common question', 'Is there parking?']);
  expect(log.at(-1)).toEqual(['Added a common question', 'Is there parking?']);
});

test('customers cannot change them, and empty or unknown ones are refused', async () => {
  const { body } = await send('post', '/questions', parking).expect(201);
  await request(app).post('/api/admin/questions').send(parking).expect(401);
  await request(app).post('/api/admin/questions').set(as('asha')).send(parking).expect(403);
  await request(app).delete(`/api/admin/questions/${body.id}`).set(as('asha')).expect(403);
  await send('post', '/questions', { ...parking, answer: ' ' }).expect(400);
  await send('post', '/questions', { ...parking, question: 'x'.repeat(201) }).expect(400);
  await send('patch', `/questions/${body.id}`, {}).expect(400);
  for (const [method, values] of [['patch', { answer: 'No' }], ['delete']]) await send(method, '/questions/00000000-0000-4000-8000-000000000000', values).expect(404);
  expect(await visible()).toHaveLength(1);
});
