import { Router } from 'express';
import { z } from 'zod';
import { messageTopic } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { answerMessage, listMessages } from '../../services/messages.js';
import { messagesQuery, messageText } from '../messages.js';
import { idParams } from '../movies.js';

const listQuery = messagesQuery.extend({ topic: z.enum(messageTopic.enumValues).optional(), q: z.string().trim().max(100).optional(), state: z.enum(['waiting']).optional() });

export function adminMessagesRouter({ db, emails }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listMessages(db, req.valid.query));
  });

  router.put('/:id/answer', validate({ params: idParams, body: z.strictObject({ text: messageText }) }), async (req, res) => {
    const message = await answerMessage(db, req.valid.params.id, req.valid.body.text);
    emails.sendSoon();
    res.json(message);
  });

  return router;
}
