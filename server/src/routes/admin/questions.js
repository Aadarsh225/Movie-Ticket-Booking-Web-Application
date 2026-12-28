import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { createQuestion, removeQuestion, updateQuestion } from '../../services/questions.js';
import { idParams } from '../movies.js';
import { patchOf } from './schemas.js';

const body = z.strictObject({ question: z.string().trim().min(1).max(200), answer: z.string().trim().min(1).max(2000) });

// Reading them is public, so only changes are here.
export function adminQuestionsRouter({ db }) {
  const router = Router();

  router.post('/', validate({ body }), async (req, res) => {
    res.status(201).json(await createQuestion(db, req.valid.body));
  });

  router.patch('/:id', validate({ params: idParams, body: patchOf(body) }), async (req, res) => {
    res.json(await updateQuestion(db, req.valid.params.id, req.valid.body));
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await removeQuestion(db, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
