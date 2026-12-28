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

// Use after requireUser. The role comes from our database on every request, so removing it takes effect at once.
export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'ADMIN_ONLY', 'Only administrators can do this.');
  next();
}

// Use after requireUser, for what a blocked customer may no longer do. Their tickets, refunds and messages stay open to them.
export function notBlocked(req, res, next) {
  if (req.user.blockedAt) throw new HttpError(403, 'ACCOUNT_BLOCKED', 'Your account cannot do this any more. Write to us on the Help page if you think this is a mistake.');
  next();
}
