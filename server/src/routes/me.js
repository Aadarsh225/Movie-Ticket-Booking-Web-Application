import { Router } from 'express';
import { z } from 'zod';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { collectData } from '../services/my-data.js';
import { listPicks } from '../services/picks.js';
import { findHabits, listSeenFilms } from '../services/seen.js';
import { chooseEmails, publicUser, saveProfile } from '../services/users.js';
import { patchOf } from './admin/schemas.js';

const emailChoices = patchOf(z.strictObject({ wantsReminders: z.boolean(), wantsReviewRequests: z.boolean(), wantsOpenings: z.boolean() }));

export function meRouter({ db, loadProfile }) {
  const router = Router();

  // Called when the site opens, which keeps our copy of the name and email current.
  router.get('/', async (req, res) => {
    let profile = null;
    try {
      profile = await loadProfile(req.user.clerkId);
    } catch (error) {
      // Our own copy is good enough while Clerk cannot answer.
      console.error('Profile not refreshed:', error.message);
    }
    const user = profile ? await saveProfile(db, req.user.clerkId, profile) : req.user;
    res.json(publicUser(user));
  });

  router.get('/films', validate({ query: z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1), show: z.enum(['unrated']).optional(), sort: z.enum(['rating', 'visits']).optional(), year: z.coerce.number().int().min(2000).max(2100).optional(), q: z.string().trim().max(100).optional() }) }), async (req, res) => {
    res.json(await listSeenFilms(db, req.user, req.valid.query));
  });

  router.get('/habits', async (req, res) => {
    res.json(await findHabits(db, req.user));
  });

  router.get('/picks', async (req, res) => {
    res.json({ items: await listPicks(db, req.user) });
  });

  router.get('/data', limitPerUser(5, 'Too many downloads. Wait a minute and try again.'), async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await collectData(db, req.user));
  });

  // Only the email choices: Clerk owns the name and email, and nobody chooses their own role.
  router.patch('/', validate({ body: emailChoices }), async (req, res) => {
    res.json(publicUser(await chooseEmails(db, req.user, req.valid.body)));
  });

  return router;
}
