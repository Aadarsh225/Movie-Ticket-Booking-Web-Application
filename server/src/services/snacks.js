import { and, asc, eq, inArray } from 'drizzle-orm';
import { refuse, UNIQUE_VIOLATION } from '../db/errors.js';
import { bookingSeats, bookingSnacks, promoCodes, snacks } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { getBooking } from './bookings.js';
import { lockUnpaid, setPrice } from './pricing.js';

const details = { id: snacks.id, name: snacks.name, price: snacks.price };

export const listSnacks = (db) => db.select(details).from(snacks).where(eq(snacks.isActive, true)).orderBy(asc(snacks.name));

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
      return { bookingId: booking.id, snackId, name, price, quantity };
    });
    await tx.delete(bookingSnacks).where(eq(bookingSnacks.bookingId, booking.id));
    if (chosen.length) await tx.insert(bookingSnacks).values(chosen);

    const seats = await tx.select({ price: bookingSeats.price }).from(bookingSeats).where(eq(bookingSeats.bookingId, booking.id));
    const price = [...seats.map((seat) => seat.price), ...chosen.map((snack) => snack.price * snack.quantity)].reduce((sum, part) => sum + part, 0);
    const promo = booking.promoCodeId && (await tx.query.promoCodes.findFirst({ where: eq(promoCodes.id, booking.promoCodeId) }));
    await setPrice(tx, booking, price, promo);
  });
  return getBooking(db, user, bookingId);
}

const nameTaken = (query) => refuse(UNIQUE_VIOLATION, query, 409, 'SNACK_EXISTS', 'There is already a snack with this name.');

export const listAllSnacks = (db) => db.select({ ...details, isActive: snacks.isActive }).from(snacks).orderBy(asc(snacks.name));

export async function createSnack(db, values) {
  const [snack] = await nameTaken(db.insert(snacks).values(values).returning());
  return snack;
}

// Bookings keep the name and price they were made with.
export async function updateSnack(db, id, values) {
  const [snack] = await nameTaken(db.update(snacks).set(values).where(eq(snacks.id, id)).returning());
  if (!snack) throw new HttpError(404, 'SNACK_NOT_FOUND', 'This snack does not exist.');
  return snack;
}
