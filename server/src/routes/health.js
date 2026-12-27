import { sql } from 'drizzle-orm';
import { Router } from 'express';

export function healthRouter({ db }) {
  const router = Router();
  router.get('/', async (req, res) => {
    try {
      await db.execute(sql`select 1`);
      res.json({ status: 'ok' });
    } catch (error) {
      console.error('Health check failed:', error.cause?.message ?? error.message);
      res.status(503).json({ status: 'unavailable' });
    }
  });
  return router;
}
