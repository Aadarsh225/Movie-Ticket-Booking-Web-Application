import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { keepReview, listForStaff, removeReview, replyToReview } from '../../services/reviews.js';
import { MAX_ROWS, reviewsCsv } from '../../services/admin/export.js';
import { idParams } from '../movies.js';
import { pageQuery } from './schemas.js';

const filters = { show: z.enum(['reported', 'all', 'unanswered']).default('reported'), q: z.string().trim().max(100).optional(), rating: z.coerce.number().int().min(1).max(5).optional(), sort: z.enum(['lowest', 'oldest']).optional() };

export function adminReviewsRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ ...filters, ...pageQuery }) }), async (req, res) => {
    res.json(await listForStaff(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    // One more than allowed, so that a list which is too long is noticed.
    const { items } = await listForStaff(db, { ...req.valid.query, page: 1, limit: MAX_ROWS + 1 });
    res.type('text/csv').send(reviewsCsv(items));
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
