import { loadEnv } from '../config/env.js';
import { createMailer } from '../email/mailer.js';
import { confirmationEmail } from '../email/templates.js';

const to = process.argv[2];
const env = loadEnv();
const mailer = createMailer(env);
if (!to || !mailer) {
  console.error(to ? 'Email is not set up. Add the SMTP settings to server/.env.' : 'Usage: npm run mail:test -w server -- someone@example.com');
  process.exit(1);
}

const sample = {
  user: { name: 'Asha' },
  movieTitle: 'Sample Movie (test email)',
  startsAt: new Date(Date.now() + 24 * 60 * 60_000),
  cinemaName: 'Regal',
  screenName: 'Screen 1',
  show: { format: '2D', language: 'hi', subtitles: 'en' },
  cinemaAddress: '1 Main Road, Bhubaneswar',
  reference: 'TESTTEST',
  total: 40000,
  seats: [{ label: 'C1' }, { label: 'C2' }],
  snacks: [],
};
try {
  const { response } = await mailer.send({ to, ...confirmationEmail(sample, env.CLIENT_URL) });
  console.log(`Accepted by the mail server: ${response}`);
} catch (error) {
  console.error('Not sent:', error.message);
  process.exitCode = 1;
}
