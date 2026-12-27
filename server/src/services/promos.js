import { and, count, desc, eq, gte, isNull, or, sql } from 'drizzle-orm';
import { refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookings, promoCodes } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDate } from '../time.js';
import { getBooking } from './bookings.js';
import { lockUnpaid, setPrice, usablePromo } from './pricing.js';

// Lowers the price of an unpaid booking. A second code replaces the first.
export async function applyPromo(db, user, bookingId, code) {
  await db.transaction(async (tx) => {
    const booking = await lockUnpaid(tx, user, bookingId, 'A promo code can only be used before paying.');

    const promo = await usablePromo(tx, booking, eq(promoCodes.code, code));
    await setPrice(tx, booking, booking.total + booking.discount, promo);
  });
  return getBooking(db, user, bookingId);
}

// The codes that visitors may see, while they still work. The best one comes first.
export async function listOffers(db) {
  const uses = sql`(select count(*) from ${bookings} where ${bookings.promoCodeId} = ${promoCodes.id} and ${bookings.status} = 'confirmed')`;
  return db
    .select({ code: promoCodes.code, percentOff: promoCodes.percentOff, lastDay: promoCodes.lastDay })
    .from(promoCodes)
    .where(and(promoCodes.isPublic, promoCodes.isActive, or(isNull(promoCodes.lastDay), gte(promoCodes.lastDay, indianDate())), or(isNull(promoCodes.maxUses), sql`${uses} < ${promoCodes.maxUses}`)))
    .orderBy(desc(promoCodes.percentOff), promoCodes.code);
}

export async function listPromos(db) {
  return db
    .select({ id: promoCodes.id, code: promoCodes.code, percentOff: promoCodes.percentOff, lastDay: promoCodes.lastDay, maxUses: promoCodes.maxUses, isActive: promoCodes.isActive, isPublic: promoCodes.isPublic, uses: count(bookings.id) })
    .from(promoCodes)
    .leftJoin(bookings, and(eq(bookings.promoCodeId, promoCodes.id), eq(bookings.status, 'confirmed')))
    .groupBy(promoCodes.id)
    .orderBy(desc(promoCodes.createdAt), promoCodes.id);
}

export async function createPromo(db, values) {
  const [promo] = await refuse(UNIQUE_VIOLATION, db.insert(promoCodes).values(values).returning(), 409, 'PROMO_EXISTS', 'This promo code already exists.');
  return promo;
}

export async function updatePromo(db, id, values) {
  const [promo] = await db.update(promoCodes).set(values).where(eq(promoCodes.id, id)).returning();
  if (!promo) throw new HttpError(404, 'PROMO_NOT_FOUND', 'This promo code does not exist.');
  return promo;
}
