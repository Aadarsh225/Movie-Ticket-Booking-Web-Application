import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { messages } from '../src/db/schema.js';
import { createEmails } from '../src/services/emails.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
afterAll(() => pool.end());

let mailer, app, admin;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  mailer = { send: vi.fn(async () => {}) };
  app = testApp({ db, mailer });
  admin = adminClient(app);
});

const write = (text, who = 'asha') => request(app).post('/api/messages').set(as(who)).send({ text });
const own = async (who) => (await request(app).get('/api/messages').set(as(who)).expect(200)).body.items;

test('a question is answered once, and the customer gets the answer by email and on the site', async () => {
  const { body: message } = await write(' Is there <b>parking</b>? ').expect(201);
  expect(message).toMatchObject({ text: 'Is there <b>parking</b>?', answer: null });
  expect((await admin('get', '/messages').expect(200)).body).toMatchObject({ waiting: 1, items: [{ id: message.id, user: { email: 'asha@example.com' } }] });

  const answers = await Promise.all(['Yes,\nbehind the cinema.', 'No.'].map((text) => admin('put', `/messages/${message.id}/answer`, { text })));
  expect(answers.map((response) => response.status).sort()).toEqual([200, 409]);
  const [saved] = await own('asha');
  expect(saved.answer).toBe(answers.find((response) => response.status === 200).body.answer);
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalled());
  await createEmails({ db, mailer, siteUrl: 'https://site.example' }).sendDue();
  expect(mailer.send).toHaveBeenCalledTimes(1);
  const [[mail]] = mailer.send.mock.calls;
  expect(mail).toMatchObject({ to: 'asha@example.com', subject: 'An answer to your message' });
  expect(mail.text).toContain(`Our answer: ${saved.answer}`);
  expect(mail.html).toContain('Is there &lt;b&gt;parking&lt;/b&gt;?');
  expect((await admin('get', '/messages')).body.waiting).toBe(0);
});

test('messages are private, and open ones come first for staff', async () => {
  const { body: first } = await write('First').expect(201);
  await write('Second', 'ravi').expect(201);
  await admin('put', `/messages/${first.id}/answer`, { text: 'Done' }).expect(200);
  await write('Third').expect(201);
  expect((await own('ravi')).map((message) => message.text)).toEqual(['Second']);
  expect((await own('asha')).map((message) => message.text)).toEqual(['Third', 'First']);
  expect(Object.keys((await own('ravi'))[0]).sort()).toEqual(['answer', 'answeredAt', 'createdAt', 'id', 'text', 'topic']);
  expect((await admin('get', '/messages')).body.items.map((message) => message.text)).toEqual(['Second', 'Third', 'First']);
  await request(app).get('/api/admin/messages').set(as('asha')).expect(403);
  await request(app).put(`/api/admin/messages/${first.id}/answer`).set(as('asha')).send({ text: 'Hi' }).expect(403);
  await request(app).get('/api/messages').expect(401);
});

test('empty and unknown messages are refused, and nobody can flood the staff', async () => {
  await write('  ').expect(400);
  await admin('put', '/messages/00000000-0000-4000-8000-000000000000/answer', { text: 'Hi' }).expect(404);
  const user = await make.user({ clerkId: 'meera' });
  await db.insert(messages).values(Array.from({ length: 4 }, () => ({ userId: user.id, text: 'Hello' })));
  const answers = await Promise.all([1, 2, 3].map(() => write('Hello', 'meera')));
  expect(answers.map((response) => response.status).sort()).toEqual([201, 409, 409]);
});

test('an answer that could not be sent is tried again', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { body: message } = await write('Hello').expect(201);
  await adminClient(testApp({ db }))('put', `/messages/${message.id}/answer`, { text: 'Hi' }).expect(200);
  mailer.send.mockRejectedValueOnce(new Error('mail server is down'));
  const emails = createEmails({ db, mailer, siteUrl: 'https://site.example' });
  expect(await emails.sendDue()).toBe(1);
  expect(await emails.sendDue()).toBe(0);
  expect(mailer.send).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

test('staff can narrow the messages to a topic, and one without a topic is about something else', async () => {
  await write('Hello').expect(201);
  await request(app).post('/api/messages').set(as('ravi')).send({ text: 'Where is my money?', topic: 'payment' }).expect(201);
  await request(app).post('/api/messages').set(as('ravi')).send({ text: 'Hi', topic: 'weather' }).expect(400);
  const { body } = await admin('get', '/messages?topic=payment').expect(200);
  expect(body).toMatchObject({ total: 1, waiting: 2, items: [{ text: 'Where is my money?', topic: 'payment' }] });
  expect((await admin('get', '/messages?topic=other')).body.items.map((message) => message.text)).toEqual(['Hello']);
  await admin('get', '/messages?topic=weather').expect(400);
});

test('a customer can withdraw their own message until it is answered', async () => {
  const withdraw = (id, who = 'asha') => request(app).delete(`/api/messages/${id}`).set(as(who));
  const { body: message } = await write('Never mind').expect(201);
  await withdraw(message.id, 'ravi').expect(404);
  await request(app).delete(`/api/messages/${message.id}`).expect(401);
  await withdraw(message.id).expect(200);
  expect(await own('asha')).toEqual([]);
  await withdraw(message.id).expect(404);
  const { body: answered } = await write('Is there parking?').expect(201);
  await admin('put', `/messages/${answered.id}/answer`, { text: 'Yes' }).expect(200);
  expect((await withdraw(answered.id).expect(409)).body.error.code).toBe('ALREADY_ANSWERED');
  expect(await own('asha')).toHaveLength(1);
});

test('staff can search in messages, answers and customers, together with a topic', async () => {
  await make.user({ clerkId: 'ravi', name: 'Ravi Das', email: 'ravi@example.com' });
  const { body: first } = await write('Is there parking?').expect(201);
  await write('My 100% refund', 'ravi').expect(201);
  await admin('put', `/messages/${first.id}/answer`, { text: 'Behind the cinema' }).expect(200);
  const found = async (query) => {
    const { body } = await admin('get', `/messages?${new URLSearchParams(query)}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map((message) => message.text);
  };
  expect(await found({ q: 'PARKING' })).toEqual(['Is there parking?']);
  expect(await found({ q: 'behind' })).toEqual(['Is there parking?']);
  expect(await found({ q: 'ravi@' })).toEqual(['My 100% refund']);
  expect(await found({ q: '%' })).toEqual(['My 100% refund']);
  expect(await found({ q: 'parking', topic: 'payment' })).toEqual([]);
});

test('staff can list only what waits for an answer, together with a search', async () => {
  const { body: first } = await write('Is there parking?').expect(201);
  await write('Is there a lift?').expect(201);
  const waiting = async (query = '') => (await admin('get', `/messages?state=waiting${query}`).expect(200)).body;
  expect(await waiting()).toMatchObject({ total: 2 });
  await admin('put', `/messages/${first.id}/answer`, { text: 'Behind the cinema' }).expect(200);
  expect((await waiting()).items.map((message) => message.text)).toEqual(['Is there a lift?']);
  expect(await waiting('&q=parking')).toMatchObject({ items: [], total: 0 });
  await admin('get', '/messages?state=answered').expect(400);
});

test('staff see how long customers waited on average, for the answers of the last 30 days', async () => {
  const average = async () => (await admin('get', '/messages').expect(200)).body.answerSeconds;
  expect(await average()).toBeNull();
  const user = await make.user({ clerkId: 'meera', name: 'Meera', email: 'meera@example.com' });
  const answered = (from, to) => ({ userId: user.id, text: 'Hello', answer: 'Hi', createdAt: inHours(from), answeredAt: inHours(to) });
  await db.insert(messages).values([answered(-10, -8), answered(-30, -26), answered(-1000, -800), { userId: user.id, text: 'Still open' }]);
  expect(await average()).toBeCloseTo(3 * 3600, 0);
  const { body } = await request(app).get('/api/messages').set(as('asha')).expect(200);
  expect(body).toMatchObject({ items: [], answerSeconds: await average() });
});

test('a message leads staff to the customer who wrote it', async () => {
  await write('Is there parking?', 'meera').expect(201);
  const [message] = (await admin('get', '/messages').expect(200)).body.items;
  const { body } = await admin('get', `/users/${message.user.id}`).expect(200);
  expect(body).toMatchObject({ email: message.user.email, messages: { items: [{ id: message.id }] } });
});

test('staff see how many messages wait on each topic, also in a narrowed list', async () => {
  const counts = async (query = '') => {
    const { body } = await admin('get', `/messages${query}`).expect(200);
    return [body.waiting, body.waitingByTopic];
  };
  expect(await counts()).toEqual([0, {}]);
  const { id: userId } = await make.user({ clerkId: 'meera' });
  const about = (topic, values) => ({ userId, topic, text: 'Hello', ...values });
  await db.insert(messages).values([about('payment'), about('payment'), about('cinema'), about('booking', { answer: 'Hi', answeredAt: new Date() })]);
  expect(await counts()).toEqual([3, { payment: 2, cinema: 1 }]);
  expect(await counts('?topic=booking')).toEqual([3, { payment: 2, cinema: 1 }]);
});

test('staff download the messages of a topic, search or state', async () => {
  const { id: userId } = await make.user({ clerkId: 'meera', name: 'Meera', email: 'meera@example.com' });
  await db.insert(messages).values([
    { userId, topic: 'payment', text: '=Where, is it', createdAt: new Date('2026-01-10T20:00:00Z') },
    { userId, topic: 'cinema', text: 'Parking', answer: 'Yes', createdAt: new Date('2026-01-10T10:00:00Z'), answeredAt: new Date('2026-01-10T11:00:00Z') },
  ]);
  const download = async (query = '') => (await admin('get', `/messages/export${query}`).expect(200)).text.trimEnd().split('\r\n');
  const rows = [`2026-01-11 01:30,payment,Meera,meera@example.com,"'=Where, is it",,`, '2026-01-10 15:30,cinema,Meera,meera@example.com,Parking,Yes,2026-01-10 16:30'];
  expect(await download()).toEqual(['Written at,About,Customer,Email,Message,Answer,Answered at', ...rows]);
  expect((await download('?state=waiting')).slice(1)).toEqual([rows[0]]);
  expect((await download('?topic=cinema&q=park')).slice(1)).toEqual([rows[1]]);
  await admin('get', '/messages/export?page=2').expect(400);
  await request(app).get('/api/admin/messages/export').set(as('meera')).expect(403);
});
test('staff correct an answer without a second email, and only once there is one', async () => {
  const { body: message } = await write('Is there parking?').expect(201);
  const correct = (text, id = message.id) => admin('patch', `/messages/${id}/answer`, { text });
  expect((await correct('Yes').expect(409)).body.error.code).toBe('NOT_ANSWERED');
  await admin('put', `/messages/${message.id}/answer`, { text: 'Yes, behind the cinma.' }).expect(200);
  await vi.waitFor(async () => expect((await db.select().from(messages))[0].answerSentAt).not.toBeNull());
  const [{ answeredAt }] = await own('asha');
  await correct('Yes, behind the cinema.').expect(200);
  expect(await own('asha')).toMatchObject([{ answer: 'Yes, behind the cinema.', answeredAt }]);
  expect(mailer.send).toHaveBeenCalledOnce();
  expect((await admin('get', '/activity')).body.items[0].action).toBe('Corrected an answer to a message');
  await correct('  ').expect(400);
  await correct('Hi', '00000000-0000-4000-8000-000000000000').expect(404);
  await request(app).patch(`/api/admin/messages/${message.id}/answer`).set(as('asha')).send({ text: 'Hi' }).expect(403);
});
