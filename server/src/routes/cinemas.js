import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { getCinema, listCinemas } from '../services/cinemas.js';
import { idParams } from './movies.js';

export function cinemasRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ items: await listCinemas(db) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getCinema(db, req.valid.params.id));
  });

  return router;
}
