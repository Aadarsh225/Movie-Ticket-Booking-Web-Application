import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { createPromo, listPromos, setPromoActive } from '../../services/promos.js';
import { promoCode } from '../bookings.js';
import { idParams } from '../movies.js';

const createBody = z.strictObject({
  code: promoCode,
  percentOff: z.number().int().min(1).max(90),
  lastDay: z.iso.date().nullable(),
  maxUses: z.number().int().min(1).max(1_000_000).nullable(),
});

// Only switching on and off can change later, so a booking always matches the code it used.
export function adminPromosRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ items: await listPromos(db) });
  });

  router.post('/', validate({ body: createBody }), async (req, res) => {
    res.status(201).json(await createPromo(db, req.valid.body));
  });

  router.patch('/:id', validate({ params: idParams, body: z.strictObject({ isActive: z.boolean() }) }), async (req, res) => {
    res.json(await setPromoActive(db, req.valid.params.id, req.valid.body.isActive));
  });

  return router;
}
