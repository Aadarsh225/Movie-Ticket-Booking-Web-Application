import { getAuth } from '@clerk/express';
import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { listSeats } from '../services/seats.js';
import { getBookableShow } from '../services/shows.js';
import { idParams } from './movies.js';

export function showsRouter({ db }) {
  const router = Router();

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getBookableShow(db, req.valid.params.id));
  });

  router.get('/:id/seats', validate({ params: idParams }), async (req, res) => {
    const show = await getBookableShow(db, req.valid.params.id);
    res.set('Cache-Control', 'no-store').json({ items: await listSeats(db, show, getAuth(req).userId) });
  });

  return router;
}
