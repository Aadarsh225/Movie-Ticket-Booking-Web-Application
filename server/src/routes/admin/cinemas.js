import { Router } from 'express';
import { z } from 'zod';
import { facility } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { createCinema, getCinema, listCinemas, removeCinema, updateCinema } from '../../services/admin/cinemas.js';
import { idParams } from '../movies.js';
import { optionalText, patchOf } from './schemas.js';

const cinemaFields = z.strictObject({
  name: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(300),
  facilities: z
    .array(z.enum(facility.enumValues))
    .refine((list) => new Set(list).size === list.length, 'A facility appears twice')
    .optional(),
  phone: optionalText(20)
    .refine((phone) => phone === null || /^\+?[\d ()-]{6,}$/.test(phone), 'Use a phone number such as +91 674 123 4567')
    .optional(),
  notice: optionalText(200).optional(),
  isActive: z.boolean().optional(),
});

export function adminCinemasRouter({ db }) {
  const router = Router();

  router.get('/', async (req, res) => {
    res.json({ items: await listCinemas(db) });
  });

  router.post('/', validate({ body: cinemaFields }), async (req, res) => {
    res.status(201).json(await createCinema(db, req.valid.body));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getCinema(db, req.valid.params.id));
  });

  router.patch('/:id', validate({ params: idParams, body: patchOf(cinemaFields) }), async (req, res) => {
    res.json(await updateCinema(db, req.valid.params.id, req.valid.body));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    res.json({ result: await removeCinema(db, req.valid.params.id) });
  });

  return router;
}
