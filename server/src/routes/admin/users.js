import { Router } from 'express';
import { z } from 'zod';
import { userRole } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { exportUsers, getUser, listUsers, setBlocked, setNote, setRole } from '../../services/admin/users.js';
import { idParams } from '../movies.js';
import { optionalText, pageQuery } from './schemas.js';

const filters = { q: z.string().trim().max(100).optional(), group: z.enum(['admins', 'blocked', 'unpaid', 'lapsed', 'missed', 'new']).optional(), sort: z.enum(['spent', 'newest', 'name']).optional() };

export function adminUsersRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ ...filters, ...pageQuery }) }), async (req, res) => {
    res.json(await listUsers(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    res.type('text/csv').send(await exportUsers(db, req.valid.query));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getUser(db, req.valid.params.id));
  });

  router.patch('/:id', validate({ params: idParams, body: z.strictObject({ role: z.enum(userRole.enumValues) }) }), async (req, res) => {
    res.json(await setRole(db, req.valid.params.id, req.valid.body.role));
  });

  router.put('/:id/blocked', validate({ params: idParams, body: z.strictObject({ blocked: z.boolean() }) }), async (req, res) => {
    res.json(await setBlocked(db, req.valid.params.id, req.valid.body.blocked));
  });

  router.put('/:id/note', validate({ params: idParams, body: z.strictObject({ note: optionalText(1000) }) }), async (req, res) => {
    res.json(await setNote(db, req.valid.params.id, req.valid.body.note));
  });

  return router;
}
