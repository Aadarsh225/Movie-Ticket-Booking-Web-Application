import { createTransport } from 'nodemailer';

// Returns null when email is not set up, so the rest of the site works without it.
export function createMailer({ SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASSWORD: pass, MAIL_FROM: address }) {
  if (!host) return null;
  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    // Other ports start in plain text; never send the password that way.
    requireTLS: port !== 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return { send: ({ to, subject, text, html }) => transport.sendMail({ from: { name: 'Movie Ticket Booking', address }, to, subject, text, html }) };
}
