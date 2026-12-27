import { Inngest } from 'inngest';
import { serve } from 'inngest/express';
import { expireBookings } from '../services/bookings.js';
import { cancelBookingsOfCancelledShows, issueRefunds } from '../services/payments.js';

// Background work, started by Inngest through /api/inngest. Every job is safe to run again.
export function jobsHandler({ env, db, gateway, emails }) {
  const client = new Inngest({
    id: 'movie-ticket-booking',
    // In production only requests signed by Inngest may start a job.
    isDev: env.NODE_ENV !== 'production',
    signingKey: env.INNGEST_SIGNING_KEY,
  });

  // Seats are free the moment a hold ends, so this only tidies up and may run late without harm.
  const tidyBookings = client.createFunction({ id: 'tidy-bookings', name: 'Expire unpaid bookings, send emails and repeat failed refunds', triggers: [{ cron: '*/5 * * * *' }] }, async ({ step }) => ({
    expired: await step.run('expire-bookings', () => expireBookings(db)),
    withdrawn: await step.run('finish-cancelled-shows', () => cancelBookingsOfCancelledShows(db, gateway)),
    emailsLeft: await step.run('send-emails', () => emails.sendDue()),
    refundsLeft: await step.run('repeat-refunds', () => issueRefunds(db, gateway)),
  }));

  return serve({ client, functions: [tidyBookings], enableUnauthedSync: false });
}
