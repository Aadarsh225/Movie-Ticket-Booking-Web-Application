import { Router } from 'express';
import { adminCinemasRouter } from './cinemas.js';
import { adminMoviesRouter } from './movies.js';
import { adminReportsRouter } from './reports.js';
import { adminScreensRouter } from './screens.js';
import { adminShowsRouter } from './shows.js';
import { adminUsersRouter } from './users.js';

export function adminRouter({ db }) {
  const router = Router();
  router.use('/movies', adminMoviesRouter({ db }));
  router.use('/cinemas', adminCinemasRouter({ db }));
  router.use('/screens', adminScreensRouter({ db }));
  router.use('/shows', adminShowsRouter({ db }));
  router.use('/reports', adminReportsRouter({ db }));
  router.use('/users', adminUsersRouter({ db }));
  return router;
}
