import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();

const server = createApp({ env }).listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`API listening on http://localhost:${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close());
}
