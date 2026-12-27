import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { setNotice } from '../../services/notice.js';

export function adminNoticeRouter({ db }) {
  const router = Router();

  router.put('/', validate({ body: z.strictObject({ text: z.string().trim().max(200) }) }), async (req, res) => {
    res.json(await setNotice(db, req.valid.body.text));
  });

  return router;
}
