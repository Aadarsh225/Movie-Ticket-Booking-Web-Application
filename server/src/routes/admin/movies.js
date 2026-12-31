import { Router } from 'express';
import { z } from 'zod';
import { certificate } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { createMovie, exportMovies, getAnyMovie, listAllMovies, removeMovie, sorts, states, updateMovie } from '../../services/admin/movies.js';
import { idParams } from '../movies.js';
import { languageCode, pageQuery, patchOf } from './schemas.js';

// Only web addresses: anything else, such as javascript:, would be unsafe as a link.
const webUrl = z.url({ protocol: /^https?$/, error: 'Use a full web address, such as https://example.com' }).max(500).nullable();

// Fields without a value here use the database defaults.
const movieFields = z.strictObject({
  title: z.string().trim().min(1).max(200),
  overview: z.string().trim().max(3000).optional(),
  genres: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
  runtime: z.number().int().min(1).max(600),
  language: languageCode,
  releaseDate: z.iso.date(),
  rating: z.number().min(0).max(10).nullable().optional(),
  certificate: z.enum(certificate.enumValues).nullable().optional(),
  popularity: z.number().min(0).optional(),
  cast: z
    .array(z.strictObject({ name: z.string().trim().min(1).max(100), character: z.string().trim().max(200).nullable(), imageUrl: webUrl }))
    .max(30)
    .optional(),
  posterUrl: webUrl.optional(),
  backdropUrl: webUrl.optional(),
  trailerUrl: webUrl.optional(),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const filters = { q: z.string().trim().max(100).optional(), state: z.enum(Object.keys(states)).optional(), sort: z.enum(Object.keys(sorts)).optional() };

export function adminMoviesRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ ...filters, ...pageQuery }) }), async (req, res) => {
    res.json(await listAllMovies(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    res.type('text/csv').send(await exportMovies(db, req.valid.query));
  });

  router.post('/', validate({ body: movieFields }), async (req, res) => {
    res.status(201).json(await createMovie(db, req.valid.body));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getAnyMovie(db, req.valid.params.id));
  });

  router.patch('/:id', validate({ params: idParams, body: patchOf(movieFields) }), async (req, res) => {
    res.json(await updateMovie(db, req.valid.params.id, req.valid.body));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    res.json({ result: await removeMovie(db, req.valid.params.id) });
  });

  return router;
}
