import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db } = connectTestDb();
afterAll(() => pool.end());

test('health responds with security headers', async () => {
  const response = await request(testApp({ db })).get('/api/health').expect(200);
  expect(response.body).toEqual({ status: 'ok' });
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-powered-by']).toBeUndefined();
});

test('only the configured client origin is allowed', async () => {
  const response = await request(testApp({ db })).get('/api/health').set('Origin', 'https://evil.example');
  expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
});

test('repeated requests are limited', async () => {
  const app = testApp({ db });
  const responses = await Promise.all(Array.from({ length: 301 }, () => request(app).get('/api/anything')));
  expect(responses.filter(({ status }) => status === 429)).toHaveLength(1);
});

test.each([
  [0, 'an invented address is ignored', '297', '296'],
  [1, 'the address given by the proxy counts', '298', '299'],
])('with %i proxies, %s', async (TRUST_PROXY, _, sameVisitor, newVisitor) => {
  const app = testApp({ db, settings: { TRUST_PROXY } });
  const visit = (address) => request(app).get('/api/anything').set('X-Forwarded-For', address);
  const remaining = (response) => /r=(\d+)/.exec(response.headers.ratelimit)[1];
  await visit('203.0.113.1');
  await visit('203.0.113.2');
  expect(remaining(await visit('203.0.113.1'))).toBe(sameVisitor);
  expect(remaining(await visit('203.0.113.3'))).toBe(newVisitor);
});

test('the server refuses to guess whether it is in production', () => {
  expect(() => parseEnv({})).toThrow(/NODE_ENV/);
});

test('production starts only when demo payments are accepted knowingly', () => {
  const live = { NODE_ENV: 'production', CLIENT_URL: 'https://a.example', DATABASE_URL: 'postgresql://a@b/c', CLERK_PUBLISHABLE_KEY: 'pk_live_x', CLERK_SECRET_KEY: 'sk_live_x' };
  expect(() => parseEnv(live)).toThrow(/DEMO_PAYMENTS/);
  expect(parseEnv({ ...live, DEMO_PAYMENTS: 'true' }).NODE_ENV).toBe('production');
});

test('invalid configuration names the setting but never prints its value', () => {
  expect(() => parseEnv({})).toThrow(/CLIENT_URL/);
  expect(() => parseEnv({ CLIENT_URL: 'secret-value' })).toThrow(/^(?!.*secret-value)/s);
});
