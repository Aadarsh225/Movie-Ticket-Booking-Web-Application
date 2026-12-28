import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from '../src/db/client.js';
import { databaseName } from '../src/db/setup.js';

export function assertTestDatabase(url) {
  if (!url) throw new Error('Set TEST_DATABASE_URL in server/.env');
  if (!databaseName(url).endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test');
  return url;
}

export function testDatabaseUrl() {
  const file = fileURLToPath(new URL('../.env', import.meta.url));
  if (!process.env.TEST_DATABASE_URL && existsSync(file)) process.loadEnvFile(file);
  return assertTestDatabase(process.env.TEST_DATABASE_URL);
}

// Children before parents, so foreign keys allow the deletes.
const tables = ['activity', 'questions', 'notice', 'messages', 'seat_alerts', 'watchlist', 'review_reports', 'review_votes', 'reviews', 'payments', 'seat_holds', 'booking_seats', 'booking_snacks', 'bookings', 'snacks', 'promo_codes', 'shows', 'seats', 'screens', 'cinemas', 'movies', 'users'];
const clear = tables.map((table) => `delete from ${table};`).join(' ');

export function connectTestDb() {
  const url = new URL(testDatabaseUrl());
  // Test data is disposable, so commits need not wait for the disk.
  url.searchParams.set('options', '-c synchronous_commit=off');
  const { pool, db } = createDb(url.href);
  return { pool, db, reset: () => pool.query(clear) };
}
