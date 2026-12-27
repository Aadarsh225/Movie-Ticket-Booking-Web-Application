import { Router } from 'express';
import { getStats } from '../../services/admin/reports.js';

export function adminReportsRouter({ db }) {
  const router = Router();

  router.get('/stats', async (req, res) => {
    res.json(await getStats(db));
  });

  return router;
}
