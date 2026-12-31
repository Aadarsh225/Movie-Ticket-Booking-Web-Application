import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { forgetMovie, forgetSeen, isSaved, listWatchlist, saveMovie, savedGenres } from '../services/watchlist.js';
import { idParams } from './movies.js';

const listQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1), bookable: z.enum(['true']).optional(), unseen: z.enum(['true']).optional(), genre: z.string().trim().max(50).optional(), sort: z.enum(['rating', 'title', 'next', 'shortest']).optional(), q: z.string().trim().max(100).optional() });

// The ids here are those of movies; every request concerns only the signed-in customer.
export function watchlistRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listWatchlist(db, req.user, req.valid.query));
  });

  router.get('/genres', async (req, res) => {
    res.json({ items: await savedGenres(db, req.user) });
  });

  router.delete('/seen', async (req, res) => {
    res.json({ removed: await forgetSeen(db, req.user) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json({ saved: await isSaved(db, req.user, req.valid.params.id) });
  });

  router.put('/:id', validate({ params: idParams }), async (req, res) => {
    await saveMovie(db, req.user, req.valid.params.id);
    res.json({ saved: true });
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await forgetMovie(db, req.user, req.valid.params.id);
    res.json({ saved: false });
  });

  return router;
}
