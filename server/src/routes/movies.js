import { Router } from 'express';
import { z } from 'zod';
import { facility, showFormat } from '../db/schema.js';
import { notBlocked } from '../middleware/auth.js';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { deleteOwnReview, listReviews, ownReview, saveReview } from '../services/reviews.js';
import { findNextShow, getMovie, lengths, listAlsoSeen, listMovies, listSimilar, movieFilters, suitableFor } from '../services/movies.js';
import { listMovieShows } from '../services/shows.js';

const listQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  person: z.string().trim().max(100).optional(),
  genre: z.string().trim().max(50).optional(),
  language: z.string().trim().max(10).optional(),
  age: z.enum(Object.keys(suitableFor)).optional(),
  length: z.enum(Object.keys(lengths)).optional(),
  year: z.coerce.number().int().min(1888).max(2100).optional(),
  rated: z.coerce.number().int().min(1).max(10).optional(),
  date: z.iso.date().optional(),
  city: z.string().trim().max(100).optional(),
  format: z.enum(showFormat.enumValues).optional(),
  subtitles: z.string().trim().max(10).optional(),
  facility: z.enum(facility.enumValues).optional(),
  section: z.enum(['featured', 'now-showing', 'best-sellers', 'last-chance', 'upcoming']).optional(),
  trailer: z.enum(['true']).optional(),
  // Needs a customer who is signed in.
  unseen: z.enum(['true']).optional(),
  sort: z.enum(['popular', 'newest', 'soonest', 'title', 'rating', 'viewers', 'wanted', 'shortest', 'longest']).default('popular'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const idParams = z.object({ id: z.uuid() });
const reviewsQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1), sort: z.enum(['newest', 'helpful', 'highest', 'lowest']).default('newest'), rating: z.coerce.number().int().min(1).max(5).optional(), text: z.enum(['true']).optional(), q: z.string().trim().max(100).optional() });
const reviewBody = z.strictObject({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(1000), spoiler: z.boolean().default(false) });
const showsQuery = z.strictObject({ date: z.iso.date().optional() });

export function moviesRouter({ db, signedIn }) {
  const router = Router();

  const signedInForUnseen = (req, res, next) => (req.valid.query.unseen ? signedIn(req, res, next) : next());

  router.get('/', validate({ query: listQuery }), signedInForUnseen, async (req, res) => {
    res.json(await listMovies(db, req.valid.query, req.user));
  });

  router.get('/filters', async (req, res) => {
    res.json(await movieFilters(db));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const { id } = req.valid.params;
    const [movie, nextShow] = await Promise.all([getMovie(db, id), findNextShow(db, id)]);
    res.json({ ...movie, nextShow });
  });

  router.get('/:id/shows', validate({ params: idParams, query: showsQuery }), async (req, res) => {
    res.json({ items: await listMovieShows(db, req.valid.params.id, req.valid.query.date) });
  });

  router.get('/:id/similar', validate({ params: idParams }), async (req, res) => {
    res.json({ items: await listSimilar(db, req.valid.params.id) });
  });

  router.get('/:id/also-seen', validate({ params: idParams }), async (req, res) => {
    res.json({ items: await listAlsoSeen(db, req.valid.params.id) });
  });

  router.get('/:id/reviews', validate({ params: idParams, query: reviewsQuery }), async (req, res) => {
    res.json(await listReviews(db, req.valid.params.id, req.valid.query));
  });

  // The signed-in customer's own review.
  router.get('/:id/review', signedIn, validate({ params: idParams }), async (req, res) => {
    res.json(await ownReview(db, req.user, req.valid.params.id));
  });

  router.put('/:id/review', signedIn, notBlocked, limitPerUser(10, 'Too many changes. Wait a minute and try again.'), validate({ params: idParams, body: reviewBody }), async (req, res) => {
    res.json(await saveReview(db, req.user, req.valid.params.id, req.valid.body));
  });

  router.delete('/:id/review', signedIn, validate({ params: idParams }), async (req, res) => {
    await deleteOwnReview(db, req.user, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
