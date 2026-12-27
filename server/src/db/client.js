import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export function createDb(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000 });
  // An idle connection can drop; without a listener that would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return { pool, db: drizzle(pool, { schema, casing: 'snake_case' }) };
}
