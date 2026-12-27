import { Router } from 'express';
import { z } from 'zod';
import { bookingStatus } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { cancelAnyBooking, checkIn, listAllBookings } from '../../services/admin/bookings.js';
import { idParams } from '../movies.js';
import { pageQuery } from './schemas.js';

const listQuery = z.strictObject({ q: z.string().trim().max(100).optional(), status: z.enum(bookingStatus.enumValues).optional(), ...pageQuery });

export function adminBookingsRouter({ db, gateway, emails }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listAllBookings(db, req.valid.query));
  });

  router.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
    const booking = await cancelAnyBooking(db, gateway, req.valid.params.id);
    emails.sendSoon();
    res.json(booking);
  });

  router.post('/:id/check-in', validate({ params: idParams }), async (req, res) => {
    res.json(await checkIn(db, req.valid.params.id));
  });

  return router;
}
