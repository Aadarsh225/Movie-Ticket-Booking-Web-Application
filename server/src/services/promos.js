import { and, count, desc, eq, gt, inArray, ne, or } from 'drizzle-orm';
import { refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookings, promoCodes } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDate } from '../time.js';
import { getBooking, LATE_GRACE } from './bookings.js';
import { lockUnpaid, setPrice } from './pricing.js';

const invalid = () => new HttpError(400, 'PROMO_INVALID', 'This promo code is not valid.');

// Lowers the price of an unpaid booking. A second code replaces the first.
export async function applyPromo(db, user, bookingId, code) {
  await db.transaction(async (tx) => {
    const booking = await lockUnpaid(tx, user, bookingId, 'A promo code can only be used before paying.');

    // Customers using one code at the same moment take turns here, so the limit holds.
    const [promo] = await tx.select().from(promoCodes).where(eq(promoCodes.code, code)).for('update');
    if (!promo?.isActive || (promo.lastDay && promo.lastDay < indianDate())) throw invalid();
    if (promo.maxUses) {
      // Includes every booking that can still be paid.
      const inUse = or(eq(bookings.status, 'confirmed'), and(inArray(bookings.status, ['pending', 'expired']), gt(bookings.expiresAt, new Date(Date.now() - LATE_GRACE))));
      const uses = await tx.$count(bookings, and(eq(bookings.promoCodeId, promo.id), ne(bookings.id, booking.id), inUse));
      if (uses >= promo.maxUses) throw new HttpError(409, 'PROMO_USED_UP', 'This promo code has been used up.');
    }

    await setPrice(tx, booking, booking.total + booking.discount, promo);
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
