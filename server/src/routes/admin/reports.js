import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { getOccupancy, getRevenue, getStats } from '../../services/admin/reports.js';

// ISO dates compare correctly as text.
const periodQuery = z
  .strictObject({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'The end date must not be before the start date' });

export function adminReportsRouter({ db }) {
  const router = Router();

  router.get('/stats', async (req, res) => {
    res.json(await getStats(db));
  });

  router.get('/revenue', validate({ query: periodQuery }), async (req, res) => {
    res.json(await getRevenue(db, req.valid.query));
  });

  router.get('/occupancy', validate({ query: periodQuery }), async (req, res) => {
    res.json(await getOccupancy(db, req.valid.query));
  });

  return router;
}
