import { Router } from 'express';
import { adminMoviesRouter } from './movies.js';

export function adminRouter({ db }) {
  const router = Router();
  router.use('/movies', adminMoviesRouter({ db }));
  return router;
}
