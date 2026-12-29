import { getAuth } from '@clerk/express';
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { listSeats } from '../services/seats.js';
import { getBookableShow, listSoonShows } from '../services/shows.js';
import { isWaiting, startWaiting, stopWaiting } from '../services/alerts.js';
import { idParams } from './movies.js';

export function showsRouter({ db, signedIn }) {
  const router = Router();

  router.get('/soon', validate({ query: z.strictObject({ city: z.string().trim().max(100).optional() }) }), async (req, res) => {
    res.json({ items: await listSoonShows(db, req.valid.query.city) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getBookableShow(db, req.valid.params.id));
  });

  router.get('/:id/seats', validate({ params: idParams }), async (req, res) => {
    const show = await getBookableShow(db, req.valid.params.id);
    res.set('Cache-Control', 'no-store').json({ items: await listSeats(db, show, getAuth(req).userId) });
  });

  // Whether the signed-in customer waits for a free seat.
  router.get('/:id/alert', signedIn, validate({ params: idParams }), async (req, res) => {
    res.json({ saved: await isWaiting(db, req.user, req.valid.params.id) });
  });

  router.put('/:id/alert', signedIn, validate({ params: idParams }), async (req, res) => {
    await startWaiting(db, req.user, req.valid.params.id);
    res.json({ saved: true });
  });

  router.delete('/:id/alert', signedIn, validate({ params: idParams }), async (req, res) => {
    await stopWaiting(db, req.user, req.valid.params.id);
    res.json({ saved: false });
  });

  return router;
}
