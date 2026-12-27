import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { getMovie, listMovies, movieFilters } from '../services/movies.js';
import { listMovieShows } from '../services/shows.js';

const listQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  genre: z.string().trim().max(50).optional(),
  language: z.string().trim().max(10).optional(),
  section: z.enum(['featured', 'now-showing', 'upcoming']).optional(),
  sort: z.enum(['popular', 'newest', 'soonest', 'title']).default('popular'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const idParams = z.object({ id: z.uuid() });
const showsQuery = z.strictObject({ date: z.iso.date().optional() });

export function moviesRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listMovies(db, req.valid.query));
  });

  router.get('/filters', async (req, res) => {
    res.json(await movieFilters(db));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getMovie(db, req.valid.params.id));
  });

  router.get('/:id/shows', validate({ params: idParams, query: showsQuery }), async (req, res) => {
    res.json({ items: await listMovieShows(db, req.valid.params.id, req.valid.query.date) });
  });

  return router;
}
