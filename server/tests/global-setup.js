import { createDatabase, runMigrations } from '../src/db/setup.js';
import { testDatabaseUrl } from './test-db.js';

export default async function setup() {
  const url = testDatabaseUrl();
  await createDatabase(url);
  await runMigrations(url);
}
