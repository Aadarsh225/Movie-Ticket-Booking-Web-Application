import { generateKeyPairSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { users } from '../src/db/schema.js';
import { factories } from './factories.js';
import { as, testApp, tokenFor } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
beforeEach(reset);
afterAll(() => pool.end());

const past = Math.floor(Date.now() / 1000) - 3600;
const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const [header, , signature] = tokenFor('user_1').split('.');
// A valid body with a different customer, still carrying the first customer's signature.
const forgedBody = tokenFor('user_2').split('.')[1];

test.each([
  ['no token', undefined, /missing$/],
  ['nonsense', 'Bearer nonsense', /^token-invalid$/],
  ['an expired token', `Bearer ${tokenFor('user_1', { exp: past, iat: past - 60, nbf: past - 60 })}`, /^session-token-expired/],
  ['a token signed by someone else', `Bearer ${tokenFor('user_1', {}, otherKey)}`, /^token-invalid-signature$/],
  ['an edited token', `Bearer ${header}.${forgedBody}.${signature}`, /^token-invalid-signature$/],
  ['a token issued for another website', `Bearer ${tokenFor('user_1', { azp: 'https://evil.example' })}`, /^token-invalid-authorized-parties$/],
])('%s is refused and stores nobody', async (name, authorization, reason) => {
  const call = request(testApp({ db })).get('/api/me');
  if (authorization) call.set('Authorization', authorization);
  const { body, headers } = await call.expect(401);
  expect(body.error.code).toBe('SIGN_IN_REQUIRED');
  expect(headers['x-clerk-auth-reason']).toMatch(reason);
  expect(await db.select().from(users)).toHaveLength(0);
});

test('a first visit stores the customer, even with simultaneous requests', async () => {
  const app = testApp({ db });
  const responses = await Promise.all(Array.from({ length: 6 }, () => request(app).get('/api/me').set(as('user_1'))));
  expect(responses.map(({ status }) => status)).toEqual(Array(6).fill(200));
  expect(responses[0].body).toEqual({ id: expect.any(String), name: 'user_1', email: 'user_1@example.com', imageUrl: null, role: 'user', wantsReminders: true, wantsReviewRequests: true, wantsOpenings: true });
  expect(await db.select().from(users)).toHaveLength(1);
});

test('profile changes are copied but the role is kept', async () => {
  await make.user({ clerkId: 'user_1', name: 'Old', role: 'admin' });
  const loadProfile = async () => ({ name: 'New', email: 'new@example.com', imageUrl: 'https://img.example/n' });
  const { body } = await request(testApp({ db, loadProfile })).get('/api/me').set(as('user_1')).expect(200);
  expect(body).toMatchObject({ name: 'New', email: 'new@example.com', role: 'admin' });
});

test('an account deleted in Clerk cannot sign in', async () => {
  await request(testApp({ db, loadProfile: async () => null })).get('/api/me').set(as('user_1')).expect(401);
});

test('a Clerk outage does not lock out known customers, and is an error for new ones', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const loadProfile = () => Promise.reject(new Error('Clerk is down'));
  await make.user({ clerkId: 'known', name: 'Asha' });
  expect((await request(testApp({ db, loadProfile })).get('/api/me').set(as('known')).expect(200)).body.name).toBe('Asha');
  await request(testApp({ db, loadProfile })).get('/api/me').set(as('user_1')).expect(500);
  log.mockRestore();
});

test('public pages work with an expired token', async () => {
  const expired = tokenFor('user_1', { exp: past, iat: past - 60, nbf: past - 60 });
  await request(testApp({ db })).get('/api/movies').set('Authorization', `Bearer ${expired}`).expect(200);
});

test('a customer changes only their own email choices, never their role', async () => {
  const app = testApp({ db });
  const other = await make.user({ clerkId: 'user_2' });
  const change = (values) => request(app).patch('/api/me').set(as('user_1')).send(values);
  expect((await change({ wantsReminders: false }).expect(200)).body).toMatchObject({ role: 'user', wantsReminders: false, wantsReviewRequests: true });
  // The next visit copies the profile again and must keep the choice.
  expect((await request(app).get('/api/me').set(as('user_1'))).body.wantsReminders).toBe(false);
  expect(await db.query.users.findFirst({ where: eq(users.id, other.id) })).toMatchObject({ wantsReminders: true });
  for (const bad of [{ role: 'admin' }, { wantsReminders: false, role: 'admin' }, { wantsReminders: 'no' }, {}]) await change(bad).expect(400);
  await request(app).patch('/api/me').send({ wantsReminders: false }).expect(401);
});
