import { loadEnv } from '../config/env.js';
import { createDatabase, databaseName } from '../db/setup.js';

const { DATABASE_URL } = loadEnv();
const created = await createDatabase(DATABASE_URL);
console.log(`Database ${databaseName(DATABASE_URL)} ${created ? 'created' : 'already exists'}`);
