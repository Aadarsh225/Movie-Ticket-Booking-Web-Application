import { Router } from 'express';
import { z } from 'zod';
import { seatCategory } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { createScreen, getScreen, markSeats, removeScreen, replaceLayout, updateScreen } from '../../services/admin/screens.js';
import { idParams } from '../movies.js';
import { patchOf } from './schemas.js';

const isUnique = (values) => new Set(values).size === values.length;

// Missing numbers are aisles.
const rows = z
  .array(
    z.strictObject({
      row: z.string().regex(/^[A-Z]{1,2}$/, 'Use one or two capital letters'),
      category: z.enum(seatCategory.enumValues),
      numbers: z.array(z.number().int().min(1).max(40)).min(1).max(40).refine(isUnique, 'A seat number appears twice in this row'),
    }),
  )
  .min(1, 'Add at least one row')
  .max(40)
  .refine((list) => isUnique(list.map(({ row }) => row)), 'A row appears twice');

const name = z.string().trim().min(1).max(50);
const createBody = z.strictObject({ cinemaId: z.uuid(), name, rows });
const seatsBody = z.strictObject({ seatIds: z.array(z.uuid()).max(1600).refine(isUnique, 'A seat appears twice') });
const updateBody = patchOf(z.strictObject({ name, isActive: z.boolean() }));

export function adminScreensRouter({ db }) {
  const router = Router();

  router.post('/', validate({ body: createBody }), async (req, res) => {
    res.status(201).json(await createScreen(db, req.valid.body));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getScreen(db, req.valid.params.id));
  });

  router.patch('/:id', validate({ params: idParams, body: updateBody }), async (req, res) => {
    res.json(await updateScreen(db, req.valid.params.id, req.valid.body));
  });

  router.put('/:id/layout', validate({ params: idParams, body: z.strictObject({ rows }) }), async (req, res) => {
    res.json(await replaceLayout(db, req.valid.params.id, req.valid.body.rows));
  });

  router.put('/:id/out-of-order', validate({ params: idParams, body: seatsBody }), async (req, res) => {
    res.json(await markSeats(db, req.valid.params.id, 'outOfOrder', req.valid.body.seatIds));
  });

  router.put('/:id/wheelchair', validate({ params: idParams, body: seatsBody }), async (req, res) => {
    res.json(await markSeats(db, req.valid.params.id, 'wheelchair', req.valid.body.seatIds));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    res.json({ result: await removeScreen(db, req.valid.params.id) });
  });

  return router;
}
