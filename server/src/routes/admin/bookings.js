import { Router } from 'express';
import { z } from 'zod';
import { bookingStatus } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { cancelAnyBooking, checkIn, exportBookings, giveSnacks, listAllBookings, undoCheckIn } from '../../services/admin/bookings.js';
import { idParams } from '../movies.js';
import { pageQuery } from './schemas.js';

const filters = { q: z.string().trim().max(100).optional(), sort: z.enum(['total']).optional(), status: z.enum(bookingStatus.enumValues).optional(), showId: z.uuid().optional(), cinemaId: z.uuid().optional(), promo: z.string().trim().max(20).optional(), refund: z.enum(['due']).optional(), date: z.iso.date().optional(), snacks: z.enum(['waiting']).optional(), reason: z.enum(['given']).optional() };
const listQuery = z.strictObject({ ...filters, ...pageQuery });

export function adminBookingsRouter({ db, gateway, emails }) {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    res.json(await listAllBookings(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    res.type('text/csv').send(await exportBookings(db, req.valid.query));
  });

  router.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
    const booking = await cancelAnyBooking(db, gateway, req.valid.params.id);
    emails.sendSoon();
    res.json(booking);
  });

  router.post('/:id/check-in', validate({ params: idParams }), async (req, res) => {
    res.json(await checkIn(db, req.valid.params.id));
  });

  router.post('/:id/undo-check-in', validate({ params: idParams }), async (req, res) => {
    res.json(await undoCheckIn(db, req.valid.params.id));
  });

  router.post('/:id/give-snacks', validate({ params: idParams }), async (req, res) => {
    res.json(await giveSnacks(db, req.valid.params.id));
  });

  return router;
}
