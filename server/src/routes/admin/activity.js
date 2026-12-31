import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { exportActivity, listActivity } from '../../services/admin/activity.js';
import { pageQuery } from './schemas.js';

const filters = { q: z.string().trim().max(100).optional(), date: z.iso.date().optional() };

export function adminActivityRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ page: pageQuery.page, ...filters }) }), async (req, res) => {
    res.json(await listActivity(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    res.type('text/csv').send(await exportActivity(db, req.valid.query));
  });

  return router;
}
