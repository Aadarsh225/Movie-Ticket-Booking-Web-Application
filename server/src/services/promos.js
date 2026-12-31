import { and, count, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { CHECK_VIOLATION, FOREIGN_KEY_VIOLATIONS, refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookings, promoCodes } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { formatPrice } from '../money.js';
import { indianDate } from '../time.js';
import { getBooking } from './bookings.js';
import { lockUnpaid, reaches, setPrice, usablePromo } from './pricing.js';

// Lowers the price of an unpaid booking. A second code replaces the first.
export async function applyPromo(db, user, bookingId, code) {
  await db.transaction(async (tx) => {
    const booking = await lockUnpaid(tx, user, bookingId, 'A promo code can only be used before paying.');

    const promo = await usablePromo(tx, booking, eq(promoCodes.code, code));
    const price = booking.total + booking.discount;
    if (!reaches(price, promo)) throw new HttpError(409, 'PROMO_MIN_SPEND', `This promo code is for bookings of ${formatPrice(promo.minSpend)} or more.`);
    await setPrice(tx, booking, price, promo);
  });
  return getBooking(db, user, bookingId);
}

// The booking costs its full price again.
export async function takeOffPromo(db, user, bookingId) {
  await db.transaction(async (tx) => {
    const booking = await lockUnpaid(tx, user, bookingId, 'A promo code can only be removed before paying.');
    await setPrice(tx, booking, booking.total + booking.discount, null);
  });
  return getBooking(db, user, bookingId);
}

// The codes that visitors may see, while they still work. The best one comes first.
export async function listOffers(db) {
  const uses = sql`(select count(*) from ${bookings} where ${bookings.promoCodeId} = ${promoCodes.id} and ${bookings.status} = 'confirmed')`;
  return db
    .select({ code: promoCodes.code, percentOff: promoCodes.percentOff, lastDay: promoCodes.lastDay, minSpend: promoCodes.minSpend, firstBooking: promoCodes.firstBooking })
    .from(promoCodes)
    .where(and(promoCodes.isPublic, promoCodes.isActive, or(isNull(promoCodes.firstDay), lte(promoCodes.firstDay, indianDate())), or(isNull(promoCodes.lastDay), gte(promoCodes.lastDay, indianDate())), or(isNull(promoCodes.maxUses), sql`${uses} < ${promoCodes.maxUses}`)))
    .orderBy(desc(promoCodes.percentOff), promoCodes.code);
}

const sumOf = (column) => sql`coalesce(sum(${column}), 0)`.mapWith(Number);

// With what the paid bookings of each code brought in and what the code cost.
export async function listPromos(db) {
  return db
    .select({ id: promoCodes.id, code: promoCodes.code, percentOff: promoCodes.percentOff, firstDay: promoCodes.firstDay, lastDay: promoCodes.lastDay, maxUses: promoCodes.maxUses, minSpend: promoCodes.minSpend, firstBooking: promoCodes.firstBooking, isActive: promoCodes.isActive, isPublic: promoCodes.isPublic, uses: count(bookings.id), revenue: sumOf(bookings.total), discount: sumOf(bookings.discount) })
    .from(promoCodes)
    .leftJoin(bookings, and(eq(bookings.promoCodeId, promoCodes.id), eq(bookings.status, 'confirmed')))
    .groupBy(promoCodes.id)
    .orderBy(desc(promoCodes.createdAt), promoCodes.id);
}

export async function createPromo(db, values) {
  const [promo] = await refuse(UNIQUE_VIOLATION, db.insert(promoCodes).values(values).returning(), 409, 'PROMO_EXISTS', 'This promo code already exists.');
  return promo;
}

const notFound = () => new HttpError(404, 'PROMO_NOT_FOUND', 'This promo code does not exist.');

// The database itself refuses while any booking refers to the code, even an unpaid or cancelled one.
export async function removePromo(db, id) {
  const removal = db.delete(promoCodes).where(eq(promoCodes.id, id)).returning({ id: promoCodes.id });
  const [promo] = await refuse(FOREIGN_KEY_VIOLATIONS, removal, 409, 'PROMO_IN_USE', 'A booking has this promo code, so it cannot be deleted. Turn it off instead.');
  if (!promo) throw notFound();
}

export async function updatePromo(db, id, values) {
  const change = db.update(promoCodes).set(values).where(eq(promoCodes.id, id)).returning();
  const [promo] = await refuse(CHECK_VIOLATION, change, 409, 'PROMO_DAYS', 'The last day cannot be before the first day.');
  if (!promo) throw notFound();
  return promo;
}
