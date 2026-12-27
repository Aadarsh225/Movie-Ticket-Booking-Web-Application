import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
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

export function connectTestDb() {
  const { pool, db } = createDb(testDatabaseUrl());

  async function reset() {
    const { rows } = await pool.query("select format('%I.%I', schemaname, tablename) as name from pg_tables where schemaname = 'public'");
    if (rows.length) await db.execute(sql.raw(`truncate ${rows.map((row) => row.name).join(', ')} restart identity cascade`));
  }

  return { pool, db, reset };
}
