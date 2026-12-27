import { afterAll, expect, test, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/client.js';
import { runMigrations } from '../src/db/setup.js';
import { assertTestDatabase, connectTestDb, testDatabaseUrl } from './test-db.js';

const { pool } = connectTestDb();
afterAll(() => pool.end());

test('tests refuse a database that is not a test database', () => {
  expect(() => assertTestDatabase('postgresql://u:p@localhost/movie_booking')).toThrow(/_test/);
  expect(() => assertTestDatabase('postgresql://u:p@localhost/movie_booking?x=_test')).toThrow(/_test/);
  expect(() => assertTestDatabase(undefined)).toThrow(/TEST_DATABASE_URL/);
});

test('migrations are applied and can be run again', async () => {
  await runMigrations(testDatabaseUrl());
  const { rows } = await pool.query("select current_database() as name, (select count(*)::int from pg_extension where extname = 'btree_gist') as gist");
  expect(rows[0].name).toMatch(/_test$/);
  expect(rows[0].gist).toBe(1);
});

test('health reports an unreachable database without leaking details', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = createDb('postgresql://nobody:secret@127.0.0.1:1/none');
  const app = createApp({ env: { CLIENT_URL: 'http://localhost:5173' }, db: broken.db });
  const response = await request(app).get('/api/health').expect(503);
  expect(response.body).toEqual({ status: 'unavailable' });
  await broken.pool.end();
  log.mockRestore();
});
