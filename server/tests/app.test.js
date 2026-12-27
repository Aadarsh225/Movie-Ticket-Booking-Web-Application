import request from 'supertest';
import { afterAll, expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { connectTestDb, testDatabaseUrl } from './test-db.js';

const env = parseEnv({ NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173/', DATABASE_URL: testDatabaseUrl() });
const { pool, db } = connectTestDb();
afterAll(() => pool.end());

test('health responds with security headers', async () => {
  const response = await request(createApp({ env, db })).get('/api/health').expect(200);
  expect(response.body).toEqual({ status: 'ok' });
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-powered-by']).toBeUndefined();
});

test('only the configured client origin is allowed', async () => {
  const response = await request(createApp({ env, db })).get('/api/health').set('Origin', 'https://evil.example');
  expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
});

test('repeated requests are limited', async () => {
  const app = createApp({ env, db });
  const responses = await Promise.all(Array.from({ length: 301 }, () => request(app).get('/api/anything')));
  expect(responses.filter(({ status }) => status === 429)).toHaveLength(1);
});

test('invalid configuration names the setting but never prints its value', () => {
  expect(() => parseEnv({})).toThrow(/CLIENT_URL/);
  expect(() => parseEnv({ CLIENT_URL: 'secret-value' })).toThrow(/^(?!.*secret-value)/s);
});
