import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { createMovie, findImported } from '../../services/admin/movies.js';

const searchQuery = z.strictObject({ q: z.string().trim().min(1).max(100) });
const importBody = z.strictObject({ tmdbId: z.number().int().positive().max(2_147_483_647) });

export function adminTmdbRouter({ db, tmdb }) {
  const router = Router();

  router.get('/', validate({ query: searchQuery }), async (req, res) => {
    const found = await tmdb.search(req.valid.query.q);
    const imported = await findImported(db, found.map((movie) => movie.tmdbId));
    res.json({ items: found.map((movie) => ({ ...movie, movieId: imported.get(movie.tmdbId) ?? null })) });
  });

  router.post('/', validate({ body: importBody }), async (req, res) => {
    res.status(201).json(await createMovie(db, await tmdb.load(req.valid.body.tmdbId)));
  });

  return router;
}
