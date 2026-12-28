import { Router } from 'express';
import { z } from 'zod';
import { reportReason } from '../db/schema.js';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { reportReview } from '../services/reviews.js';
import { idParams } from './movies.js';

export function reviewsRouter({ db }) {
  const router = Router();

  router.post('/:id/report', limitPerUser(10, 'Too many reports. Wait a minute and try again.'), validate({ params: idParams, body: z.strictObject({ reason: z.enum(reportReason.enumValues) }) }), async (req, res) => {
    await reportReview(db, req.user, req.valid.params.id, req.valid.body.reason);
    res.json({ result: 'reported' });
  });

  return router;
}
