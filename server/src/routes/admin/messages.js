import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { answerMessage, listMessages } from '../../services/messages.js';
import { messagesQuery, messageText } from '../messages.js';
import { idParams } from '../movies.js';

export function adminMessagesRouter({ db, emails }) {
  const router = Router();

  router.get('/', validate({ query: messagesQuery }), async (req, res) => {
    res.json(await listMessages(db, req.valid.query.page));
  });

  router.put('/:id/answer', validate({ params: idParams, body: z.strictObject({ text: messageText }) }), async (req, res) => {
    const message = await answerMessage(db, req.valid.params.id, req.valid.body.text);
    emails.sendSoon();
    res.json(message);
  });

  return router;
}
