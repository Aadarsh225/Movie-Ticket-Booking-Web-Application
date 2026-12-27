import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { bookings, users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { bookingView, present } from '../bookings.js';
import { cancelAndRefund } from '../payments.js';
import { containsPattern } from '../search.js';

const CHECK_IN_OPENS = 4 * 60 * 60_000;

const notFound = () => new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking does not exist.');
const view = { columns: bookingView.columns, with: { ...bookingView.with, user: { columns: { name: true, email: true } } } };

export async function listAllBookings(db, { q, status, page, limit }) {
  const text = q && containsPattern(q);
  const customers = db.select({ id: users.id }).from(users).where(or(ilike(users.name, text), ilike(users.email, text)));
  const where = and(status && eq(bookings.status, status), q ? or(ilike(bookings.reference, text), inArray(bookings.userId, customers)) : undefined);
  const [items, [{ total }]] = await Promise.all([
    db.query.bookings.findMany({ where, ...view, orderBy: [desc(bookings.createdAt), bookings.id], limit, offset: (page - 1) * limit }),
    db.select({ total: count() }).from(bookings).where(where),
  ]);
  return { items: items.map(present), page, pages: Math.ceil(total / limit), total };
}

async function getAnyBooking(db, id) {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, id), ...view });
  if (!booking) throw notFound();
  return present(booking);
}

// Lets a customer in. The row lock makes sure that only one of two scans succeeds.
export async function checkIn(db, id) {
  await db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id)).for('update');
    if (!booking) throw notFound();
    if (booking.status !== 'confirmed') throw new HttpError(409, 'NOT_CONFIRMED', 'This booking is not a valid ticket.');
    if (booking.checkedInAt) throw new HttpError(409, 'ALREADY_CHECKED_IN', 'This ticket has already been used.');
    if (booking.startsAt - Date.now() > CHECK_IN_OPENS) throw new HttpError(409, 'TOO_EARLY', 'Check-in opens 4 hours before the show. Look at the date on the ticket.');
    await tx.update(bookings).set({ checkedInAt: new Date() }).where(eq(bookings.id, id));
  });
  return getAnyBooking(db, id);
}

export async function cancelAnyBooking(db, gateway, id) {
  await cancelAndRefund(db, gateway, eq(bookings.id, id), (booking) => {
    if (booking.status === 'expired') throw new HttpError(409, 'NOT_CANCELLABLE', 'This booking has already expired.');
  });
  return getAnyBooking(db, id);
}
