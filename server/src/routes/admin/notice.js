import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { setNotice } from '../../services/notice.js';
import { indianDate } from '../../time.js';

const noticeBody = z
  .strictObject({ text: z.string().trim().max(200), lastDay: z.iso.date().nullable().default(null) })
  .refine(({ lastDay }) => !lastDay || lastDay >= indianDate(), { path: ['lastDay'], message: 'Choose today or a later day' });

export function adminNoticeRouter({ db }) {
  const router = Router();

  router.put('/', validate({ body: noticeBody }), async (req, res) => {
    res.json(await setNotice(db, req.valid.body));
  });

  return router;
}
