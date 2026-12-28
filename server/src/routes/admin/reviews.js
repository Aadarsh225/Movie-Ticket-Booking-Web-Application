import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { keepReview, listReported, removeReview, replyToReview } from '../../services/reviews.js';
import { idParams } from '../movies.js';
import { pageQuery } from './schemas.js';

export function adminReviewsRouter({ db }) {
  const router = Router();

  // Only those that customers reported; all the others are on the pages of the films.
  router.get('/', validate({ query: z.strictObject(pageQuery) }), async (req, res) => {
    res.json(await listReported(db, req.valid.query));
  });

  router.post('/:id/keep', validate({ params: idParams }), async (req, res) => {
    await keepReview(db, req.valid.params.id);
    res.json({ result: 'kept' });
  });

  router.put('/:id/reply', validate({ params: idParams, body: z.strictObject({ text: z.string().trim().max(1000) }) }), async (req, res) => {
    res.json(await replyToReview(db, req.valid.params.id, req.valid.body.text));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await removeReview(db, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
