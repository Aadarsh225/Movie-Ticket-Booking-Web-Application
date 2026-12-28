import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { listSeenFilms } from '../services/seen.js';
import { chooseEmails, publicUser, saveProfile } from '../services/users.js';
import { patchOf } from './admin/schemas.js';

const emailChoices = patchOf(z.strictObject({ wantsReminders: z.boolean(), wantsReviewRequests: z.boolean() }));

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

  router.get('/films', validate({ query: z.strictObject({ page: z.coerce.number().int().min(1).max(1000).default(1) }) }), async (req, res) => {
    res.json(await listSeenFilms(db, req.user, req.valid.query.page));
  });

  // Only the email choices: Clerk owns the name and email, and nobody chooses their own role.
  router.patch('/', validate({ body: emailChoices }), async (req, res) => {
    res.json(publicUser(await chooseEmails(db, req.user, req.valid.body)));
  });

  return router;
}
