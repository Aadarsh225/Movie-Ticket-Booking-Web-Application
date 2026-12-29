import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { createSnack, listAllSnacks, updateSnack } from '../../services/snacks.js';
import { idParams } from '../movies.js';
import { optionalText, patchOf } from './schemas.js';

// Whole paise, from 1 rupee to 10,000 rupees.
const body = z.strictObject({ name: z.string().trim().min(1).max(60), price: z.number().int().min(100).max(1_000_000), vegetarian: z.boolean().nullable().optional(), allergens: optionalText(120).optional(), isActive: z.boolean() });

// Snacks are taken off the menu instead of being deleted, because old bookings refer to them.
export function adminSnacksRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ items: await listAllSnacks(db) });
  });

  router.post('/', validate({ body }), async (req, res) => {
    res.status(201).json(await createSnack(db, req.valid.body));
  });

  router.patch('/:id', validate({ params: idParams, body: patchOf(body) }), async (req, res) => {
    res.json(await updateSnack(db, req.valid.params.id, req.valid.body));
  });

  return router;
}
