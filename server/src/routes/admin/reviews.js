import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { removeReview } from '../../services/reviews.js';
import { idParams } from '../movies.js';

export function adminReviewsRouter({ db }) {
  const router = Router();

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await removeReview(db, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
