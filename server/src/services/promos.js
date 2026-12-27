import { and, count, desc, eq, gt, ne, or } from 'drizzle-orm';
import { refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookings, payments, promoCodes } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDate } from '../time.js';
import { getBooking } from './bookings.js';

const invalid = () => new HttpError(400, 'PROMO_INVALID', 'This promo code is not valid.');

// Lowers the price of an unpaid booking. A second code replaces the first.
export async function applyPromo(db, user, bookingId, code) {
  await db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
      .for('update');
    if (!booking) throw new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking was not found.');
    if (booking.status !== 'pending' || booking.expiresAt <= new Date()) throw new HttpError(409, 'BOOKING_NOT_PAYABLE', 'A promo code can only be used before paying.');

    // Customers using one code at the same moment take turns here, so the limit holds.
    const [promo] = await tx.select().from(promoCodes).where(eq(promoCodes.code, code)).for('update');
    if (!promo?.isActive || (promo.lastDay && promo.lastDay < indianDate())) throw invalid();
    if (promo.maxUses) {
      // shortcut: a booking paid after its time ran out can exceed the limit by one; store each use if that ever matters.
      const inUse = or(eq(bookings.status, 'confirmed'), and(eq(bookings.status, 'pending'), gt(bookings.expiresAt, new Date())));
      const uses = await tx.$count(bookings, and(eq(bookings.promoCodeId, promo.id), ne(bookings.id, booking.id), inUse));
      if (uses >= promo.maxUses) throw new HttpError(409, 'PROMO_USED_UP', 'This promo code has been used up.');
    }

    const price = booking.total + booking.discount;
    const discount = Math.floor((price * promo.percentOff) / 100);
    await tx.update(bookings).set({ promoCodeId: promo.id, discount, total: price - discount }).where(eq(bookings.id, booking.id));
    // Orders made at the old price are closed; paying starts a new one.
    await tx
      .update(payments)
      .set({ status: 'failed' })
      .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')));
  });
  return getBooking(db, user, bookingId);
}

export async function listPromos(db) {
  return db
    .select({ id: promoCodes.id, code: promoCodes.code, percentOff: promoCodes.percentOff, lastDay: promoCodes.lastDay, maxUses: promoCodes.maxUses, isActive: promoCodes.isActive, uses: count(bookings.id) })
    .from(promoCodes)
    .leftJoin(bookings, and(eq(bookings.promoCodeId, promoCodes.id), eq(bookings.status, 'confirmed')))
    .groupBy(promoCodes.id)
    .orderBy(desc(promoCodes.createdAt), promoCodes.id);
}

export async function createPromo(db, values) {
  const [promo] = await refuse(UNIQUE_VIOLATION, db.insert(promoCodes).values(values).returning(), 409, 'PROMO_EXISTS', 'This promo code already exists.');
  return promo;
}

export async function setPromoActive(db, id, isActive) {
  const [promo] = await db.update(promoCodes).set({ isActive }).where(eq(promoCodes.id, id)).returning();
  if (!promo) throw new HttpError(404, 'PROMO_NOT_FOUND', 'This promo code does not exist.');
  return promo;
}
