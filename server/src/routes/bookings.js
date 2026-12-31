import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../errors.js';
import { notBlocked } from '../middleware/auth.js';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { createBooking, getBooking, listBookings } from '../services/bookings.js';
import { cancelOwnBooking, startPayment } from '../services/payments.js';
import { applyPromo, takeOffPromo } from '../services/promos.js';
import { chooseSnacks, listLastSnacks } from '../services/snacks.js';
import { idParams } from './movies.js';

export const promoCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers');

const createBody = z.strictObject({
  showId: z.uuid(),
  seatIds: z
    .array(z.uuid())
    .min(1, 'Choose at least one seat')
    .max(10, 'Choose up to 10 seats')
    .refine((ids) => new Set(ids).size === ids.length, 'Each seat can be chosen once'),
});

const cancelBody = z.strictObject({ reason: z.string().trim().max(200).optional() });

const snacksBody = z.strictObject({
  items: z
    .array(z.strictObject({ snackId: z.uuid(), quantity: z.number().int().min(1).max(10) }))
    .max(50)
    .refine((items) => new Set(items.map((item) => item.snackId)).size === items.length, 'Each snack can be listed once'),
});

const listQuery = z.strictObject({
  when: z.enum(['upcoming', 'past', 'cancelled']).default('upcoming'),
  q: z.string().trim().max(100).optional(),
  // Of the show, not of the booking.
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export function bookingsRouter({ db, gateway, emails }) {
  const router = Router();

  // Slows down anyone trying to block seats across many showtimes.
  const createLimit = limitPerUser(10, 'Too many booking attempts. Wait a minute and try again.');
  const paymentLimit = limitPerUser(20, 'Too many payment attempts. Wait a minute and try again.');

  router.post('/', notBlocked, createLimit, validate({ body: createBody }), async (req, res) => {
    const id = await createBooking(db, req.user, req.valid.body);
    res.status(201).json({ id });
  });

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listBookings(db, req.user, req.valid.query));
  });

  router.get('/last-snacks', async (req, res) => {
    res.json({ items: await listLastSnacks(db, req.user) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getBooking(db, req.user, req.valid.params.id));
  });

  router.post('/:id/cancel', validate({ params: idParams, body: cancelBody }), async (req, res) => {
    const booking = await cancelOwnBooking(db, gateway, req.user, req.valid.params.id, req.valid.body.reason || null);
    emails.sendSoon();
    res.json(booking);
  });

  router.post('/:id/email', limitPerUser(2, 'The email was sent a moment ago. Look in your spam folder, or try again in a minute.'), validate({ params: idParams }), async (req, res) => {
    const booking = await getBooking(db, req.user, req.valid.params.id);
    if (booking.status !== 'confirmed' || booking.startsAt <= new Date()) throw new HttpError(409, 'NO_TICKET', 'Only the ticket of a paid, upcoming booking can be sent.');
    res.json({ sentTo: await emails.sendTicket(booking.id) });
  });

  router.post('/:id/payment', paymentLimit, validate({ params: idParams }), async (req, res) => {
    res.json(await startPayment(db, gateway, req.user, req.valid.params.id));
  });

  router.put('/:id/snacks', limitPerUser(60, 'Too many changes. Wait a minute and try again.'), validate({ params: idParams, body: snacksBody }), async (req, res) => {
    res.json(await chooseSnacks(db, req.user, req.valid.params.id, req.valid.body.items));
  });

  // Slow enough that codes cannot be guessed.
  const promoLimit = limitPerUser(10, 'Too many promo codes tried. Wait a minute and try again.');
  router.post('/:id/promo', promoLimit, validate({ params: idParams, body: z.strictObject({ code: promoCode }) }), async (req, res) => {
    res.json(await applyPromo(db, req.user, req.valid.params.id, req.valid.body.code));
  });

  router.delete('/:id/promo', validate({ params: idParams }), async (req, res) => {
    res.json(await takeOffPromo(db, req.user, req.valid.params.id));
  });

  return router;
}
