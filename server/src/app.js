import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { readToken } from './auth/clerk.js';
import { jobsHandler } from './jobs/index.js';
import { requireAdmin, requireUser } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { adminRouter } from './routes/admin/index.js';
import { bookingsRouter } from './routes/bookings.js';
import { cinemasRouter } from './routes/cinemas.js';
import { demoGatewayRouter } from './routes/demo-gateway.js';
import { healthRouter } from './routes/health.js';
import { meRouter } from './routes/me.js';
import { messagesRouter } from './routes/messages.js';
import { moviesRouter } from './routes/movies.js';
import { paymentsRouter } from './routes/payments.js';
import { reviewsRouter } from './routes/reviews.js';
import { showsRouter } from './routes/shows.js';
import { watchlistRouter } from './routes/watchlist.js';
import { paymentWebhook } from './routes/webhooks.js';
import { createEmails } from './services/emails.js';
import { getNotice } from './services/notice.js';
import { listOffers } from './services/promos.js';
import { listQuestions } from './services/questions.js';
import { latestReviews } from './services/reviews.js';
import { listSnacks } from './services/snacks.js';

export function createApp({ env, db, gateway, tmdb, mailer, loadProfile }) {
  const app = express();
  const emails = createEmails({ db, mailer, siteUrl: env.CLIENT_URL });
  const signedIn = requireUser({ db, loadProfile });

  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL }));
  app.use('/api/health', healthRouter({ db }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' } },
    }),
  );
  // Before the JSON parser, because the signature covers the exact bytes that were sent.
  app.use('/api/webhooks/payments', paymentWebhook({ db, gateway, emails }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/inngest', jobsHandler({ env, db, gateway, emails }));
  app.use('/api', readToken(env));
  app.use('/api/movies', moviesRouter({ db, signedIn }));
  app.use('/api/shows', showsRouter({ db, signedIn }));
  app.use('/api/cinemas', cinemasRouter({ db }));
  app.get('/api/notice', async (req, res) => {
    res.json(await getNotice(db));
  });
  app.get('/api/offers', async (req, res) => {
    res.json({ items: await listOffers(db) });
  });
  app.get('/api/questions', async (req, res) => {
    res.json({ items: await listQuestions(db) });
  });
  app.get('/api/reviews/latest', async (req, res) => {
    res.json({ items: await latestReviews(db) });
  });
  app.get('/api/snacks', async (req, res) => {
    res.json({ items: await listSnacks(db) });
  });

  app.use('/api/me', signedIn, meRouter({ db, loadProfile }));
  app.use('/api/bookings', signedIn, bookingsRouter({ db, gateway, emails }));
  app.use('/api/messages', signedIn, messagesRouter({ db }));
  app.use('/api/reviews', signedIn, reviewsRouter({ db }));
  app.use('/api/watchlist', signedIn, watchlistRouter({ db }));
  app.use('/api/payments', signedIn, paymentsRouter({ db, gateway, emails }));
  app.use('/api/demo-gateway', signedIn, demoGatewayRouter({ db, gateway }));
  // Everything below /api/admin is refused here, before any admin route is reached.
  app.use('/api/admin', signedIn, requireAdmin, adminRouter({ db, gateway, tmdb, emails }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
