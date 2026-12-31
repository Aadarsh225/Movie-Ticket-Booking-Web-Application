import { Router } from 'express';
import { z } from 'zod';
import { messageTopic } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { MAX_ROWS, messagesCsv } from '../../services/admin/export.js';
import { answerMessage, correctAnswer, listMessages } from '../../services/messages.js';
import { messagesQuery, messageText } from '../messages.js';
import { idParams } from '../movies.js';

const filters = { topic: z.enum(messageTopic.enumValues).optional(), q: z.string().trim().max(100).optional(), state: z.enum(['waiting']).optional() };

const answerBody = z.strictObject({ text: messageText });

export function adminMessagesRouter({ db, emails }) {
  const router = Router();

  router.get('/', validate({ query: messagesQuery.extend(filters) }), async (req, res) => {
    res.json(await listMessages(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    // One more than allowed, so that a list which is too long is noticed.
    const { items } = await listMessages(db, { ...req.valid.query, page: 1, limit: MAX_ROWS + 1 });
    res.type('text/csv').send(messagesCsv(items));
  });

  router.put('/:id/answer', validate({ params: idParams, body: answerBody }), async (req, res) => {
    const message = await answerMessage(db, req.valid.params.id, req.valid.body.text);
    emails.sendSoon();
    res.json(message);
  });

  router.patch('/:id/answer', validate({ params: idParams, body: answerBody }), async (req, res) => {
    res.json(await correctAnswer(db, req.valid.params.id, req.valid.body.text));
  });

  return router;
}
