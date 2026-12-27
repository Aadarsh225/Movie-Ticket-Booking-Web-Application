import { and, count, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { bookings, payments, users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { bookingView, present } from '../bookings.js';
import { cancelAndRelease, issueRefunds } from '../payments.js';
import { containsPattern } from '../search.js';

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

// Cancels a booking, frees its seats and returns the money if it was paid. Safe to repeat.
export async function cancelAndRefund(db, gateway, id) {
  await db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id)).for('update');
    if (!booking) throw notFound();
    if (booking.status === 'expired') throw new HttpError(409, 'NOT_CANCELLABLE', 'This booking has already expired.');
    if (booking.status === 'cancelled') return;
    await cancelAndRelease(tx, id);
    await tx
      .update(payments)
      .set({ refundRequestedAt: new Date() })
      .where(and(eq(payments.bookingId, id), eq(payments.status, 'paid')));
  });
  // Outside the transaction, so a gateway failure cannot undo the cancellation. Repeating tries the refund again.
  await issueRefunds(db, gateway, eq(payments.bookingId, id));
  return getAnyBooking(db, id);
}
