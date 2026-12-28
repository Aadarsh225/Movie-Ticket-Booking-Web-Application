import { createServer } from 'node:net';
import { expect, test } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { createMailer } from '../src/email/mailer.js';
import { confirmationEmail } from '../src/email/templates.js';

const booking = {
  user: { name: '<img src=x onerror=alert(1)>' },
  movieTitle: 'Tom & "Jerry"',
  startsAt: new Date('2027-01-10T13:00:00Z'),
  cinemaName: "Raja's",
  screenName: 'Screen 1',
  show: { format: '3D', language: 'or', subtitles: 'en' },
  cinemaAddress: '1 Main Road',
  reference: 'ABCD2345',
  total: 40050,
  seats: [{ label: 'C10', seat: { wheelchair: true } }, { label: 'C2', seat: { wheelchair: false } }],
  snacks: [{ name: 'Salted <popcorn>', quantity: 2 }],
};

test('the confirmation has the facts in Indian time and escapes names', () => {
  const { subject, text, html } = confirmationEmail(booking, 'https://site.example/bookings/1?a=1&b=2');
  expect(subject).toBe('Your tickets for Tom & "Jerry"');
  expect(text).toMatch(/Sunday,? 10 January, 6:30\spm/);
  expect(text).toContain('Seats: C2, C10 (wheelchair space)');
  expect(text).toContain("Cinema: Raja's, Screen 1, 3D");
  expect(text).toContain('Language: Odia, English subtitles');
  expect(text).toContain('Snacks: 2 × Salted <popcorn>');
  expect(text).toContain('Paid: ₹400.50');
  expect(html).not.toContain('<img');
  expect(html).toContain('Hello &lt;img src=x onerror=alert(1)&gt;,');
  expect(html).toContain('Tom &amp; &quot;Jerry&quot;');
  expect(html).toContain('Raja&#39;s');
  expect(html).toContain('href="https://site.example/bookings/1?a=1&amp;b=2"');
});

test('email is optional, but half a configuration is refused', () => {
  const env = { NODE_ENV: 'test', CLIENT_URL: 'https://a.example', DATABASE_URL: 'postgresql://a@b/c', CLERK_PUBLISHABLE_KEY: 'pk_test_x', CLERK_SECRET_KEY: 'sk_test_x' };
  expect(createMailer(parseEnv(env))).toBeNull();
  expect(createMailer(parseEnv({ ...env, SMTP_HOST: '' }))).toBeNull();
  expect(() => parseEnv({ ...env, SMTP_HOST: 'smtp.example' })).toThrow(/SMTP_PASSWORD/);
  const full = { ...env, SMTP_HOST: 'smtp.example', SMTP_PORT: '465', SMTP_USER: 'a@b.example', SMTP_PASSWORD: 'x', MAIL_FROM: 'a@b.example' };
  expect(createMailer(parseEnv(full))).not.toBeNull();
});

test('the password is never sent over a connection without encryption', async () => {
  const heard = [];
  const server = createServer((socket) => {
    socket.on('error', () => {});
    socket.write('220 plain\r\n');
    socket.on('data', (data) => {
      heard.push(String(data));
      socket.write(/^(EHLO|HELO)/.test(data) ? '250-plain\r\n250 AUTH PLAIN LOGIN\r\n' : '500 no\r\n');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const mailer = createMailer({ SMTP_HOST: '127.0.0.1', SMTP_PORT: server.address().port, SMTP_USER: 'a', SMTP_PASSWORD: 'secret', MAIL_FROM: 'a@b.example' });
  await expect(mailer.send({ to: 'c@d.example', subject: 'x', text: 'x' })).rejects.toThrow();
  expect(heard.join('')).toMatch(/STARTTLS/);
  expect(heard.join('')).not.toMatch(/AUTH/);
  server.close();
});
