import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { bookings, bookingSnacks, payments, promoCodes, screens, shows, users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { indianDayRange } from '../../time.js';
import { bookingView, present } from '../bookings.js';
import { cancelAndRefund } from '../payments.js';
import { containsPattern } from '../search.js';
import { bookingsCsv, MAX_ROWS } from './export.js';
import { refundDue } from './reports.js';

const CHECK_IN_OPENS = 4 * 60 * 60_000;

const notFound = () => new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking does not exist.');
const view = { columns: bookingView.columns, with: { ...bookingView.with, user: { columns: { id: true, name: true, email: true } } } };

const newestFirst = [desc(bookings.createdAt), bookings.id];
const inOrder = (sort) => (sort === 'total' ? [desc(bookings.total), ...newestFirst] : newestFirst);

function matching(db, { q, status, showId, cinemaId, promo, refund, date, snacks, reason }) {
  // The day of the show, not of the booking.
  const day = date && indianDayRange(date);
  const text = q && containsPattern(q);
  const customers = db.select({ id: users.id }).from(users).where(or(ilike(users.name, text), ilike(users.email, text)));
  const unpaidRefunds = db.select({ id: payments.bookingId }).from(payments).where(refundDue);
  const withSnacks = db.select({ id: bookingSnacks.bookingId }).from(bookingSnacks);
  const waitingForSnacks = and(eq(bookings.status, 'confirmed'), isNull(bookings.snacksGivenAt), inArray(bookings.id, withSnacks));
  const atCinema = cinemaId && db.select({ id: shows.id }).from(shows).innerJoin(screens, eq(screens.id, shows.screenId)).where(eq(screens.cinemaId, cinemaId));
  const withCode = db.select({ id: promoCodes.id }).from(promoCodes).where(eq(promoCodes.code, promo));
  return and(
    snacks && waitingForSnacks,
    promo ? inArray(bookings.promoCodeId, withCode) : undefined,
    reason && isNotNull(bookings.cancelReason),
    status && eq(bookings.status, status),
    showId && eq(bookings.showId, showId),
    atCinema && inArray(bookings.showId, atCinema),
    refund && inArray(bookings.id, unpaidRefunds),
    day && gte(bookings.startsAt, day.start),
    day && lt(bookings.startsAt, day.end),
    q ? or(ilike(bookings.reference, text), inArray(bookings.userId, customers)) : undefined,
  );
}

// The same bookings as the list, as text for a spreadsheet.
export async function exportBookings(db, filters) {
  const items = await db.query.bookings.findMany({ where: matching(db, filters), ...view, orderBy: inOrder(filters.sort), limit: MAX_ROWS + 1 });
  return bookingsCsv(items.map(present));
}

export async function listAllBookings(db, { page, limit, ...filters }) {
  const where = matching(db, filters);
  const [items, [{ total, paid }]] = await Promise.all([
    db.query.bookings.findMany({ where, ...view, orderBy: inOrder(filters.sort), limit, offset: (page - 1) * limit }),
    // Only what is still paid for: a cancelled booking was refunded.
    db.select({ total: count(), paid: sql`coalesce(sum(${bookings.total}) filter (where ${bookings.status} = 'confirmed'), 0)`.mapWith(Number) }).from(bookings).where(where),
  ]);
  return { items: items.map(present), page, pages: Math.ceil(total / limit), total, paid };
}

async function getAnyBooking(db, id) {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, id), ...view });
  if (!booking) throw notFound();
  return present(booking);
}

// Something staff do once for a valid ticket. The row lock makes sure that only one of two scans succeeds.
async function serveOnce(db, id, column, refuse) {
  await db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, id)).for('update');
    if (!booking) throw notFound();
    if (booking.status !== 'confirmed') throw new HttpError(409, 'NOT_CONFIRMED', 'This booking is not a valid ticket.');
    await refuse(booking, tx);
    if (booking.startsAt - Date.now() > CHECK_IN_OPENS) throw new HttpError(409, 'TOO_EARLY', 'Check-in opens 4 hours before the show. Look at the date on the ticket.');
    await tx.update(bookings).set({ [column]: new Date() }).where(eq(bookings.id, id));
  });
  return getAnyBooking(db, id);
}

export const checkIn = (db, id) =>
  serveOnce(db, id, 'checkedInAt', (booking) => {
    if (booking.checkedInAt) throw new HttpError(409, 'ALREADY_CHECKED_IN', 'This ticket has already been used.');
  });

// After a mistake at the door, so that the ticket works again.
export async function undoCheckIn(db, id) {
  const [booking] = await db.update(bookings).set({ checkedInAt: null }).where(and(eq(bookings.id, id), isNotNull(bookings.checkedInAt))).returning({ id: bookings.id });
  if (booking) return getAnyBooking(db, id);
  if (await db.$count(bookings, eq(bookings.id, id))) throw new HttpError(409, 'NOT_CHECKED_IN', 'This ticket is not checked in.');
  throw notFound();
}

export const giveSnacks = (db, id) =>
  serveOnce(db, id, 'snacksGivenAt', async (booking, tx) => {
    if (booking.snacksGivenAt) throw new HttpError(409, 'SNACKS_COLLECTED', 'These snacks have already been collected.');
    if (!(await tx.$count(bookingSnacks, eq(bookingSnacks.bookingId, id)))) throw new HttpError(409, 'NO_SNACKS', 'This booking has no snacks.');
  });

export async function cancelAnyBooking(db, gateway, id) {
  await cancelAndRefund(db, gateway, eq(bookings.id, id), (booking) => {
    if (booking.status === 'expired') throw new HttpError(409, 'NOT_CANCELLABLE', 'This booking has already expired.');
  });
  return getAnyBooking(db, id);
}
