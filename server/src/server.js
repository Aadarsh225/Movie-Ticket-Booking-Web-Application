import { sql } from 'drizzle-orm';
import { createProfileLoader } from './auth/clerk.js';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createDb } from './db/client.js';
import { createMailer } from './email/mailer.js';
import { createDemoGateway } from './payments/demo-gateway.js';
import { createTmdb } from './tmdb.js';

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);
await db.execute(sql`select 1`);

const gateway = createDemoGateway(env.CLERK_SECRET_KEY, { webhookUrl: `http://127.0.0.1:${env.PORT}/api/webhooks/payments` });
const server = createApp({ env, db, gateway, tmdb: createTmdb(env.TMDB_ACCESS_TOKEN), mailer: createMailer(env), loadProfile: createProfileLoader(env) }).listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`API listening on http://localhost:${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => pool.end()));
}
