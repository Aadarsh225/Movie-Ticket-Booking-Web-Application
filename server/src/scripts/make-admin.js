import { loadEnv } from '../config/env.js';
import { createDb } from '../db/client.js';
import { makeAdmin } from '../services/users.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run make-admin -w server -- someone@example.com');
  process.exit(1);
}

const { pool, db } = createDb(loadEnv().DATABASE_URL);
try {
  await makeAdmin(db, email);
  console.log(`${email} is now an administrator`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
