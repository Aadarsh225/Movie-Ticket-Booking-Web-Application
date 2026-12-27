import { and, eq } from 'drizzle-orm';
import { bookings, payments } from '../db/schema.js';
import { HttpError } from '../errors.js';

// The customer's own booking, locked, while its price may still change. `refusal` explains why it may not.
export async function lockUnpaid(tx, user, bookingId, refusal) {
  const [booking] = await tx
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
    .for('update');
  if (!booking) throw new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking was not found.');
  if (booking.status !== 'pending' || booking.expiresAt <= new Date()) throw new HttpError(409, 'BOOKING_NOT_PAYABLE', refusal);
  return booking;
}

// Stores the price of everything in the booking, less the percentage of its promo code.
export async function setPrice(tx, booking, price, promo) {
  const discount = promo ? Math.floor((price * promo.percentOff) / 100) : 0;
  await tx.update(bookings).set({ promoCodeId: promo?.id ?? null, discount, total: price - discount }).where(eq(bookings.id, booking.id));
  // Orders made at the old price are closed; paying starts a new one.
  await tx
    .update(payments)
    .set({ status: 'failed' })
    .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
}
