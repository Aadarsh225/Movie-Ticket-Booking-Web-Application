import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { FOREIGN_KEY_VIOLATIONS, refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookings, bookingSeats, bookingSnacks, promoCodes, snacks } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { getBooking } from './bookings.js';
import { lockUnpaid, setPrice, storeSnacks } from './pricing.js';

const details = { id: snacks.id, name: snacks.name, price: snacks.price, vegetarian: snacks.vegetarian, allergens: snacks.allergens };

// The outer table is written out, because Drizzle leaves its name out of a query on one table.
const soldLately = sql`(select coalesce(sum(ordered.quantity), 0) from booking_snacks ordered inner join bookings on bookings.id = ordered.booking_id where ordered.snack_id = snacks.id and bookings.status = 'confirmed' and bookings.confirmed_at > now() - interval '30 days')`.mapWith(Number);

// The menu, with the snack that was sold most in the last 30 days marked. How much was sold stays with the staff.
export async function listSnacks(db) {
  const menu = await db
    .select({ ...details, sold: soldLately })
    .from(snacks)
    .where(eq(snacks.isActive, true))
    .orderBy(asc(snacks.name));
  const most = Math.max(1, ...menu.map((snack) => snack.sold));
  return menu.map(({ sold, ...snack }) => ({ ...snack, popular: sold === most }));
}

// What the customer had with their latest paid booking with snacks, as far as it is still sold.
export async function listLastSnacks(db, user) {
  const [latest] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(bookingSnacks, eq(bookingSnacks.bookingId, bookings.id))
    .where(and(eq(bookings.userId, user.id), eq(bookings.status, 'confirmed')))
    .orderBy(desc(bookings.confirmedAt))
    .limit(1);
  if (!latest) return [];
  return db
    .select({ snackId: snacks.id, name: snacks.name, quantity: bookingSnacks.quantity })
    .from(bookingSnacks)
    .innerJoin(snacks, eq(snacks.id, bookingSnacks.snackId))
    .where(and(eq(bookingSnacks.bookingId, latest.id), eq(snacks.isActive, true)))
    .orderBy(asc(snacks.name));
}

// Replaces the snacks of an unpaid booking. Names and prices come only from the menu, never from the request.
export async function chooseSnacks(db, user, bookingId, items) {
  await db.transaction(async (tx) => {
    const booking = await lockUnpaid(tx, user, bookingId, 'Snacks can only be changed before paying.');
    const ids = items.map((item) => item.snackId);
    const menu = ids.length
      ? await tx
          .select(details)
          .from(snacks)
          .where(and(inArray(snacks.id, ids), eq(snacks.isActive, true)))
      : [];
    if (menu.length !== ids.length) throw new HttpError(400, 'SNACK_NOT_AVAILABLE', 'One of these snacks is no longer sold. Reload the page to see the current menu.');

    const chosen = items.map(({ snackId, quantity }) => {
      const { name, price } = menu.find((snack) => snack.id === snackId);
      return { snackId, name, price, quantity };
    });
    const snacksPrice = await storeSnacks(tx, booking, chosen);

    const seats = await tx.select({ price: bookingSeats.price }).from(bookingSeats).where(eq(bookingSeats.bookingId, booking.id));
    const price = seats.reduce((sum, seat) => sum + seat.price, snacksPrice);
    const promo = booking.promoCodeId && (await tx.query.promoCodes.findFirst({ where: eq(promoCodes.id, booking.promoCodeId) }));
    await setPrice(tx, booking, price, promo);
  });
  return getBooking(db, user, bookingId);
}

const notFound = () => new HttpError(404, 'SNACK_NOT_FOUND', 'This snack does not exist.');

const nameTaken = (query) => refuse(UNIQUE_VIOLATION, query, 409, 'SNACK_EXISTS', 'There is already a snack with this name.');

const paidSum = (value) => sql`coalesce(sum(${value}) filter (where ${bookings.status} = 'confirmed'), 0)`.mapWith(Number);

// With what was sold of each and the income from it, before any promo code.
export const listAllSnacks = (db) =>
  db
    .select({ ...details, isActive: snacks.isActive, sold: paidSum(bookingSnacks.quantity), income: paidSum(sql`${bookingSnacks.price} * ${bookingSnacks.quantity}`) })
    .from(snacks)
    .leftJoin(bookingSnacks, eq(bookingSnacks.snackId, snacks.id))
    .leftJoin(bookings, eq(bookings.id, bookingSnacks.bookingId))
    .groupBy(snacks.id)
    .orderBy(asc(snacks.name));

export async function createSnack(db, values) {
  const [snack] = await nameTaken(db.insert(snacks).values(values).returning());
  return snack;
}

// Bookings keep the name and price they were made with.
export async function updateSnack(db, id, values) {
  const [snack] = await nameTaken(db.update(snacks).set(values).where(eq(snacks.id, id)).returning());
  if (!snack) throw notFound();
  return snack;
}

// The database itself refuses while any booking refers to the snack, even an unpaid or cancelled one.
export async function removeSnack(db, id) {
  const removal = db.delete(snacks).where(eq(snacks.id, id)).returning({ id: snacks.id });
  const [snack] = await refuse(FOREIGN_KEY_VIOLATIONS, removal, 409, 'SNACK_IN_USE', 'A booking has this snack, so it cannot be deleted. Take it off the menu instead.');
  if (!snack) throw notFound();
}
