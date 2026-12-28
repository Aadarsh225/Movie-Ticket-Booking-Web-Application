import { Router } from 'express';
import { z } from 'zod';
import { messageTopic } from '../db/schema.js';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { listOwnMessages, sendMessage, withdrawMessage } from '../services/messages.js';
import { idParams } from './movies.js';

export const messageText = z.string().trim().min(1, 'Write a message first').max(2000);
export const messagesQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(10000).default(1) });

const messageBody = z.strictObject({ topic: z.enum(messageTopic.enumValues).default('other'), text: messageText });

export function messagesRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: messagesQuery }), async (req, res) => {
    res.json(await listOwnMessages(db, req.user, req.valid.query.page));
  });

  router.post('/', limitPerUser(5, 'Too many messages. Wait a minute and try again.'), validate({ body: messageBody }), async (req, res) => {
    res.status(201).json(await sendMessage(db, req.user, req.valid.body));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await withdrawMessage(db, req.user, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
