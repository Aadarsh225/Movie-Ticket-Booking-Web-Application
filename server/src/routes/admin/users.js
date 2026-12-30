import { Router } from 'express';
import { z } from 'zod';
import { userRole } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { getUser, listUsers, setBlocked, setRole } from '../../services/admin/users.js';
import { idParams } from '../movies.js';
import { pageQuery } from './schemas.js';

const listQuery = z.strictObject({ q: z.string().trim().max(100).optional(), group: z.enum(['admins', 'blocked']).optional(), sort: z.enum(['spent', 'newest']).optional(), ...pageQuery });

export function adminUsersRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listUsers(db, req.valid.query));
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

  return router;
}
