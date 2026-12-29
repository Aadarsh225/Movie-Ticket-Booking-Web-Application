import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { createPromo, listPromos, removePromo, updatePromo } from '../../services/promos.js';
import { promoCode } from '../bookings.js';
import { idParams } from '../movies.js';
import { patchOf } from './schemas.js';

const maxUses = z.number().int().min(1).max(1_000_000).nullable();

const createBody = z.strictObject({
  code: promoCode,
  percentOff: z.number().int().min(1).max(90),
  firstDay: z.iso.date().nullable().default(null),
  lastDay: z.iso.date().nullable(),
  maxUses,
  // Whole paise, from 1 rupee to 1 lakh rupees.
  minSpend: z.number().int().min(100).max(10_000_000).nullable().default(null),
  firstBooking: z.boolean().default(false),
  isPublic: z.boolean().default(false),
}).refine(({ firstDay, lastDay }) => !firstDay || !lastDay || firstDay <= lastDay, { path: ['lastDay'], message: 'The last day cannot be before the first day' });

// Only the last day and the number of uses can change. The discount and its conditions never do, so a booking always matches the code it used.
export function adminPromosRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ items: await listPromos(db) });
  });

  router.post('/', validate({ body: createBody }), async (req, res) => {
    res.status(201).json(await createPromo(db, req.valid.body));
  });

  router.patch('/:id', validate({ params: idParams, body: patchOf(z.strictObject({ isActive: z.boolean(), isPublic: z.boolean(), lastDay: z.iso.date().nullable(), maxUses })) }), async (req, res) => {
    res.json(await updatePromo(db, req.valid.params.id, req.valid.body));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await removePromo(db, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
