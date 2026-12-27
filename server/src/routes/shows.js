import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { getBookableShow } from '../services/shows.js';
import { idParams } from './movies.js';

export function showsRouter({ db }) {
  const router = Router();

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getBookableShow(db, req.valid.params.id));
  });

  return router;
}
