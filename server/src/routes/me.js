import { Router } from 'express';
import { publicUser, saveProfile } from '../services/users.js';

export function meRouter({ db, loadProfile }) {
  const router = Router();

  // Called when the site opens, which keeps our copy of the name and email current.
  router.get('/', async (req, res) => {
    const profile = await loadProfile(req.user.clerkId);
    const user = profile ? await saveProfile(db, req.user.clerkId, profile) : req.user;
    res.json(publicUser(user));
  });

  return router;
}
