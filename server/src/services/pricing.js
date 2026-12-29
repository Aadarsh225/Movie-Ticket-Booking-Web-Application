import { and, eq, gt, inArray, ne, or } from 'drizzle-orm';
import { bookings, bookingSnacks, payments, promoCodes, snacks } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDate } from '../time.js';

// A payment this long after the hold ended still counts. Later ones are refunded, so nobody can keep an old price or promo code.
export const LATE_GRACE = 5 * 60_000;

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

export const reaches = (price, promo) => price >= (promo.minSpend ?? 0);

// Stores the price of everything in the booking, less the percentage of its promo code. A code whose minimum is no longer reached is dropped.
export async function setPrice(tx, booking, price, promo) {
  const usable = promo && reaches(price, promo) ? promo : null;
  const discount = usable ? Math.floor((price * usable.percentOff) / 100) : 0;
  await tx.update(bookings).set({ promoCodeId: usable?.id ?? null, discount, total: price - discount }).where(eq(bookings.id, booking.id));
  // Orders made at the old price are closed; paying starts a new one.
  await tx
    .update(payments)
    .set({ status: 'failed' })
    .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
}

// The promo code, locked, if this booking may use it now.
export async function usablePromo(tx, booking, which) {
  // Customers using one code at the same moment take turns here, so the limit holds.
  const [promo] = await tx.select().from(promoCodes).where(which).for('update');
  if (!promo?.isActive || (promo.lastDay && promo.lastDay < indianDate())) throw new HttpError(400, 'PROMO_INVALID', 'This promo code is not valid.');
  if (promo.firstDay && promo.firstDay > indianDate()) throw new HttpError(400, 'PROMO_NOT_STARTED', 'This promo code cannot be used yet.');
  // Includes every booking that can still be paid.
  const inUse = or(eq(bookings.status, 'confirmed'), and(inArray(bookings.status, ['pending', 'expired']), gt(bookings.expiresAt, new Date(Date.now() - LATE_GRACE))));
  if (promo.firstBooking) {
    const others = and(eq(bookings.userId, booking.userId), ne(bookings.id, booking.id), or(eq(bookings.status, 'confirmed'), and(eq(bookings.promoCodeId, promo.id), inUse)));
    if (await tx.$count(bookings, others)) throw new HttpError(409, 'PROMO_FIRST_BOOKING', 'This promo code works once, on your first booking.');
  }
  if (promo.maxUses) {
    const uses = await tx.$count(bookings, and(eq(bookings.promoCodeId, promo.id), ne(bookings.id, booking.id), inUse));
    if (uses >= promo.maxUses) throw new HttpError(409, 'PROMO_USED_UP', 'This promo code has been used up.');
  }
  return promo;
}

// Replaces the snacks of a booking and returns their price.
export async function storeSnacks(tx, booking, chosen) {
  await tx.delete(bookingSnacks).where(eq(bookingSnacks.bookingId, booking.id));
  if (chosen.length) await tx.insert(bookingSnacks).values(chosen.map((snack) => ({ bookingId: booking.id, ...snack })));
  return chosen.reduce((sum, snack) => sum + snack.price * snack.quantity, 0);
}

// Moves snacks and promo code to the booking that replaces another, at today's prices. What is no longer offered is left behind.
export async function carryExtras(tx, replaced, booking) {
  const chosen = await tx
    .select({ snackId: snacks.id, name: snacks.name, price: snacks.price, quantity: bookingSnacks.quantity })
    .from(bookingSnacks)
    .innerJoin(snacks, eq(snacks.id, bookingSnacks.snackId))
    .where(and(eq(bookingSnacks.bookingId, replaced.id), eq(snacks.isActive, true)));
  let promo = null;
  try {
    if (replaced.promoCodeId) promo = await usablePromo(tx, booking, eq(promoCodes.id, replaced.promoCodeId));
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
  }
  await setPrice(tx, booking, booking.total + (await storeSnacks(tx, booking, chosen)), promo);
}
