import { createSign, generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createDemoGateway } from '../src/payments/demo-gateway.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const CLIENT_URL = 'http://localhost:5173';
const ISSUER = 'https://test.clerk.accounts.dev';
// Clerk marks session tokens with this header value and refuses other kinds.
const SESSION_CATEGORY = 'cl_B7d4PD111AAA';

const env = parseEnv({
  NODE_ENV: 'test',
  CLIENT_URL: `${CLIENT_URL}/`,
  DATABASE_URL: 'postgresql://unused@localhost/unused_test',
  CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('test.clerk.accounts.dev$').toString('base64')}`,
  CLERK_SECRET_KEY: 'sk_test_unused',
  CLERK_JWT_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
});

export const demoGateway = createDemoGateway('test');

// The real application with Clerk's real token check; only profile lookups are faked.
export function testApp({ db, settings, gateway = demoGateway, tmdb, mailer, loadProfile = async (clerkId) => ({ name: clerkId, email: `${clerkId}@example.com`, imageUrl: null }) }) {
  return createApp({ env: { ...env, ...settings }, db, gateway, tmdb, mailer, loadProfile });
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function tokenFor(clerkId, claims = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ISSUER, sub: clerkId, sid: 'sess_1', azp: CLIENT_URL, iat: now - 5, nbf: now - 5, exp: now + 60, v: 2, sts: 'active', ...claims };
  const content = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: SESSION_CATEGORY })}.${encode(payload)}`;
  return `${content}.${createSign('RSA-SHA256').update(content).sign(key, 'base64url')}`;
}

export const as = (clerkId) => ({ Authorization: `Bearer ${tokenFor(clerkId)}` });

// Sends a request as an administrator, who must exist in the database.
export const adminClient = (app) => (method, path, body) => request(app)[method](`/api/admin${path}`).set(as('boss')).send(body);
