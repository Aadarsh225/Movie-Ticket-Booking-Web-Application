import { loadEnv } from '../config/env.js';
import { databaseName, runMigrations } from '../db/setup.js';

const { DATABASE_URL } = loadEnv();
await runMigrations(DATABASE_URL);
console.log(`Database ${databaseName(DATABASE_URL)} is up to date`);
