import { randomInt } from 'node:crypto';
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lt, lte, ne, not, or } from 'drizzle-orm';
import { bookings, bookingSeats, seats, shows, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianYearRange } from '../time.js';
import { carryExtras } from './pricing.js';
import { containsPattern } from './search.js';
import { holdSeats, releaseSeats, seatLabel, seatsTaken } from './seats.js';
import { getBookableShow } from './shows.js';

export const HOLD_MINUTES = 10;
// Unpaid bookings per customer, so that one account cannot block seats everywhere.
const MAX_OPEN = 3;
// Customers may return paid tickets until this long before the show.
const REFUND_CUTOFF = 2 * 60 * 60_000;

export const isRefundable = (booking) => booking.status === 'confirmed' && !booking.checkedInAt && !booking.snacksGivenAt && booking.startsAt - Date.now() >= REFUND_CUTOFF;

// No 0, O, 1 or I, because people read references aloud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const createReference = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

async function closePending(tx, status, condition) {
  const closed = await tx
    .update(bookings)
    .set({ status })
    .where(and(eq(bookings.status, 'pending'), condition))
    .returning({ id: bookings.id, promoCodeId: bookings.promoCodeId, expiresAt: bookings.expiresAt });
  for (const { id } of closed) await releaseSeats(tx, id);
  return closed;
}

// Marks unpaid bookings whose time is up. Returns how many. A payment that still arrives later is handled by settlePayment.
export async function expireBookings(db) {
  const overdue = lte(bookings.expiresAt, new Date());
  const due = await db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.status, 'pending'), overdue));
  let expired = 0;
  // One at a time, so that a customer who is paying never waits for the whole list.
  for (const { id } of due) expired += (await db.transaction((tx) => closePending(tx, 'expired', and(eq(bookings.id, id), overdue)))).length;
  return expired;
}

// Prices come only from the show, never from the request.
export async function createBooking(db, user, { showId, seatIds }) {
  return db.transaction(async (tx) => {
    // Bookings by one customer run one at a time, so they cannot hold several sets of seats for a show.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');

    // Waits for an administrator who is changing this show, so the time and prices copied below are current.
    await tx.select({ id: shows.id }).from(shows).where(eq(shows.id, showId)).for('key share');
    const show = await getBookableShow(tx, showId);
    const chosen = await tx
      .select()
      .from(seats)
      .where(and(inArray(seats.id, seatIds), eq(seats.screenId, show.screen.id)))
      // Waits for an administrator who is taking one of these seats out of order.
      .for('share');
    if (chosen.length !== seatIds.length) throw new HttpError(400, 'INVALID_SEATS', 'Some of these seats do not belong to this showtime.');
    const broken = chosen.filter((seat) => seat.outOfOrder);
    if (broken.length) throw seatsTaken(broken.map(seatLabel).sort());

    const [replaced] = await closePending(tx, 'cancelled', and(eq(bookings.userId, user.id), eq(bookings.showId, showId)));
    const open = await tx.$count(bookings, and(eq(bookings.userId, user.id), eq(bookings.status, 'pending'), gt(bookings.expiresAt, new Date())));
    if (open >= MAX_OPEN) throw new HttpError(409, 'TOO_MANY_HOLDS', `You have ${MAX_OPEN} unpaid bookings. Pay for or cancel one of them first.`);

    const items = chosen.map((seat) => ({ seatId: seat.id, label: seatLabel(seat), category: seat.category, price: show.prices[seat.category] }));
    const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
    const [booking] = await tx
      .insert(bookings)
      .values({
        reference: createReference(),
        userId: user.id,
        showId,
        total: items.reduce((sum, item) => sum + item.price, 0),
        expiresAt,
        movieTitle: show.movie.title,
        moviePosterUrl: show.movie.posterUrl,
        cinemaName: show.cinema.name,
        cinemaAddress: `${show.cinema.address}, ${show.cinema.city}`,
        screenName: show.screen.name,
        startsAt: show.startsAt,
      })
      .returning();
    await holdSeats(tx, { showId, seatIds, bookingId: booking.id, heldUntil: expiresAt });
    await tx.insert(bookingSeats).values(items.map((item) => ({ bookingId: booking.id, ...item })));
    // Changing seats must not cost the customer the snacks and promo code already chosen.
    if (replaced?.expiresAt > new Date()) await carryExtras(tx, replaced, booking);
    return booking.id;
  });
}

// An unpaid booking counts as expired the moment its time is up, even before the clean-up job has run.
export function present({ payments, promo, show, seats: booked, ...booking }) {
  const secondsLeft = Math.max(0, Math.ceil((booking.expiresAt - Date.now()) / 1000));
  const live = booking.status === 'pending' && secondsLeft > 0;
  const refunds = payments.filter((payment) => payment.refundRequestedAt);
  const refund = refunds.length === 0 ? null : refunds.every((payment) => payment.status === 'refunded') ? 'done' : 'due';
  return { ...booking, seats: booked.map(({ seat, ...rest }) => ({ ...rest, wheelchair: seat.wheelchair })), movieId: show.movieId, isFilmListed: show.movie.isActive, endsAt: show.endsAt, format: show.format, language: show.language, subtitles: show.subtitles, note: show.note, cinemaId: show.screen.cinema.id, isCinemaListed: show.screen.cinema.isActive, cinemaPhone: show.screen.cinema.phone, cinemaNotice: show.screen.cinema.notice, promoCode: promo?.code ?? null, refund, showCancelled: Boolean(show.cancelledAt), canCancel: live || isRefundable(booking), status: booking.status === 'pending' && !live ? 'expired' : booking.status, secondsLeft: live ? secondsLeft : 0 };
}

export const bookingView = { columns: { userId: false, promoCodeId: false, updatedAt: false, confirmationSentAt: false, reminderSentAt: false, cancellationSentAt: false, reviewRequestSentAt: false }, with: { show: { columns: { movieId: true, endsAt: true, format: true, language: true, subtitles: true, note: true, cancelledAt: true }, with: { movie: { columns: { isActive: true } }, screen: { columns: {}, with: { cinema: { columns: { id: true, isActive: true, phone: true, notice: true } } } } } }, promo: { columns: { code: true } }, seats: { columns: { label: true, category: true, price: true }, with: { seat: { columns: { wheelchair: true } } } }, snacks: { columns: { snackId: true, name: true, price: true, quantity: true } }, payments: { columns: { status: true, refundRequestedAt: true } } } };

export async function getBooking(db, user, id) {
  const booking = await db.query.bookings.findFirst({ where: and(eq(bookings.id, id), eq(bookings.userId, user.id)), ...bookingView });
  // The same answer for a missing booking and someone else's, so nothing is revealed.
  if (!booking) throw new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking was not found.');
  return present(booking);
}

export async function listBookings(db, user, { when, q, year, page, limit }) {
  const now = new Date();
  const upcoming = and(gt(bookings.startsAt, now), or(eq(bookings.status, 'confirmed'), and(eq(bookings.status, 'pending'), gt(bookings.expiresAt, now))));
  // Every booking is in exactly one of these. Those that were never paid are with the cancelled ones.
  const lists = { upcoming, past: and(eq(bookings.status, 'confirmed'), lte(bookings.startsAt, now)), cancelled: and(ne(bookings.status, 'confirmed'), not(upcoming)) };
  const matches = q ? or(...[bookings.movieTitle, bookings.cinemaName, bookings.cinemaAddress, bookings.reference].map((column) => ilike(column, containsPattern(q)))) : undefined;
  const wanted = year && indianYearRange(year);
  const inYear = wanted ? and(gte(bookings.startsAt, wanted.start), lt(bookings.startsAt, wanted.end)) : undefined;
  const where = and(eq(bookings.userId, user.id), lists[when], matches, inYear);
  const order = when === 'upcoming' ? asc : desc;
  const [items, [{ total }]] = await Promise.all([
    db.query.bookings.findMany({ where, ...bookingView, orderBy: [order(bookings.startsAt), desc(bookings.createdAt), bookings.id], limit, offset: (page - 1) * limit }),
    db.select({ total: count() }).from(bookings).where(where),
  ]);
  return { items: items.map(present), page, pages: Math.ceil(total / limit), total };
}
