import { Router } from 'express';
import { recordActivity } from '../../middleware/activity.js';
import { adminActivityRouter } from './activity.js';
import { adminBookingsRouter } from './bookings.js';
import { adminCinemasRouter } from './cinemas.js';
import { adminMessagesRouter } from './messages.js';
import { adminMoviesRouter } from './movies.js';
import { adminNoticeRouter } from './notice.js';
import { adminPromosRouter } from './promos.js';
import { adminQuestionsRouter } from './questions.js';
import { adminReportsRouter } from './reports.js';
import { adminReviewsRouter } from './reviews.js';
import { adminScreensRouter } from './screens.js';
import { adminShowsRouter } from './shows.js';
import { adminSnacksRouter } from './snacks.js';
import { adminTmdbRouter } from './tmdb.js';
import { adminUsersRouter } from './users.js';

export function adminRouter({ db, gateway, tmdb, emails }) {
  const router = Router();
  router.use(recordActivity({ db }));
  router.use('/activity', adminActivityRouter({ db }));
  router.use('/movies', adminMoviesRouter({ db }));
  router.use('/tmdb', adminTmdbRouter({ db, tmdb }));
  router.use('/cinemas', adminCinemasRouter({ db }));
  router.use('/screens', adminScreensRouter({ db }));
  router.use('/shows', adminShowsRouter({ db, gateway, emails }));
  router.use('/reports', adminReportsRouter({ db }));
  router.use('/users', adminUsersRouter({ db }));
  router.use('/bookings', adminBookingsRouter({ db, gateway, emails }));
  router.use('/promos', adminPromosRouter({ db }));
  router.use('/messages', adminMessagesRouter({ db, emails }));
  router.use('/notice', adminNoticeRouter({ db }));
  router.use('/questions', adminQuestionsRouter({ db }));
  router.use('/snacks', adminSnacksRouter({ db }));
  router.use('/reviews', adminReviewsRouter({ db }));
  return router;
}
