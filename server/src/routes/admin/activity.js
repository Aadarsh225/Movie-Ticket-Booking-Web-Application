import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { listActivity } from '../../services/admin/activity.js';
import { pageQuery } from './schemas.js';

export function adminActivityRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ page: pageQuery.page, q: z.string().trim().max(100).optional(), date: z.iso.date().optional() }) }), async (req, res) => {
    res.json(await listActivity(db, req.valid.query));
  });

  return router;
}
