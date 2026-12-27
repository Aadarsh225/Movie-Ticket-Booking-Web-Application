import { getAuth } from '@clerk/express';
import { HttpError } from '../errors.js';
import { findUser, saveProfile } from '../services/users.js';

const signInRequired = () => new HttpError(401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');

// Sets req.user. A customer is stored the first time they use the API.
export function requireUser({ db, loadProfile }) {
  return async (req, res, next) => {
    const { userId: clerkId } = getAuth(req);
    if (!clerkId) throw signInRequired();

    let user = await findUser(db, clerkId);
    if (!user) {
      const profile = await loadProfile(clerkId);
      if (!profile) throw signInRequired();
      user = await saveProfile(db, clerkId, profile);
    }
    req.user = user;
    next();
  };
}
