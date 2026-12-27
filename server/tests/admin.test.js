import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { users } from '../src/db/schema.js';
import { makeAdmin } from '../src/services/users.js';
import { factories } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
beforeEach(reset);
afterAll(() => pool.end());

// No admin route has this address, so 404 means the request got past the admin check.
const visit = (headers = {}) => request(app).get('/api/admin/anything').set(headers);

test('visitors and customers are stopped, administrators get through', async () => {
  await make.user({ clerkId: 'customer' });
  await make.user({ clerkId: 'boss', role: 'admin' });
  await visit().expect(401);
  expect((await visit(as('customer')).expect(403)).body.error.code).toBe('ADMIN_ONLY');
  await visit(as('boss')).expect(404);
});

test('losing the role takes effect on the next request', async () => {
  const boss = await make.user({ clerkId: 'boss', role: 'admin' });
  await visit(as('boss')).expect(404);
  await db.update(users).set({ role: 'user' }).where(eq(users.id, boss.id));
  await visit(as('boss')).expect(403);
});

test('make-admin finds the user whatever the letter case and changes nobody else', async () => {
  await make.user({ clerkId: 'a', email: 'Asha@Example.com' });
  await make.user({ clerkId: 'b', email: 'other@example.com' });
  await makeAdmin(db, 'asha@example.com');
  const roles = Object.fromEntries((await db.select().from(users)).map((user) => [user.clerkId, user.role]));
  expect(roles).toEqual({ a: 'admin', b: 'user' });
});

test('make-admin refuses unknown and ambiguous emails', async () => {
  await make.user({ clerkId: 'a', email: 'same@example.com' });
  await make.user({ clerkId: 'b', email: 'same@example.com' });
  await expect(makeAdmin(db, 'nobody@example.com')).rejects.toThrow(/No user/);
  await expect(makeAdmin(db, 'same@example.com')).rejects.toThrow(/Several users/);
  expect(await db.select().from(users).where(eq(users.role, 'admin'))).toHaveLength(0);
});
