import { Router } from 'express';
import { adminCinemasRouter } from './cinemas.js';
import { adminMoviesRouter } from './movies.js';
import { adminScreensRouter } from './screens.js';

export function adminRouter({ db }) {
  const router = Router();
  router.use('/movies', adminMoviesRouter({ db }));
  router.use('/cinemas', adminCinemasRouter({ db }));
  router.use('/screens', adminScreensRouter({ db }));
  return router;
}
