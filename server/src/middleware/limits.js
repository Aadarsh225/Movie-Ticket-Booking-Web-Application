import { rateLimit } from 'express-rate-limit';

// Use after requireUser. Allows `limit` requests a minute for each customer.
export const limitPerUser = (limit, message) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message } },
  });
