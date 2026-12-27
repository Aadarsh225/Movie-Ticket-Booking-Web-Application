import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { createDb } from './client.js';

const migrationsFolder = fileURLToPath(new URL('../../migrations', import.meta.url));

export function databaseName(connectionString) {
  return decodeURIComponent(new URL(connectionString).pathname.slice(1));
}

export async function createDatabase(connectionString) {
  const name = databaseName(connectionString);
  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';

  const client = new pg.Client({ connectionString: adminUrl.href, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [name]);
    if (rowCount) return false;
    await client.query(`create database ${client.escapeIdentifier(name)}`);
    return true;
  } finally {
    await client.end();
  }
}

export async function runMigrations(connectionString) {
  const { pool, db } = createDb(connectionString);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}
