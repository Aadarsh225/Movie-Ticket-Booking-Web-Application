import { Router } from 'express';
import { z } from 'zod';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { listOwnMessages, sendMessage } from '../services/messages.js';

export const messageText = z.string().trim().min(1, 'Write a message first').max(2000);
export const messagesQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(10000).default(1) });

export function messagesRouter({ db }) {
  const router = Router();

  router.get('/', validate({ query: messagesQuery }), async (req, res) => {
    res.json(await listOwnMessages(db, req.user, req.valid.query.page));
  });

  router.post('/', limitPerUser(5, 'Too many messages. Wait a minute and try again.'), validate({ body: z.strictObject({ text: messageText }) }), async (req, res) => {
    res.status(201).json(await sendMessage(db, req.user, req.valid.body.text));
  });

  return router;
}
