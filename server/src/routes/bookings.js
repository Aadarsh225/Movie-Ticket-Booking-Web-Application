import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { createBooking } from '../services/bookings.js';

const createBody = z.strictObject({
  showId: z.uuid(),
  seatIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one seat')
    .max(10, 'Choose up to 10 seats')
    .refine((ids) => new Set(ids).size === ids.length, 'Each seat can be chosen once'),
});

export function bookingsRouter({ db }) {
  const router = Router();

  // Slows down anyone trying to block seats across many showtimes.
  const createLimit = rateLimit({
    windowMs: 60_000,
    limit: 10,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many booking attempts. Wait a minute and try again.' } },
  });

  router.post('/', createLimit, validate({ body: createBody }), async (req, res) => {
    const id = await createBooking(db, req.user, req.valid.body);
    res.status(201).json({ id });
  });

  return router;
}
