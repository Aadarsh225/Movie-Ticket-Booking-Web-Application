import { randomInt } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { bookings, bookingSeats, seats, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { holdSeats, releaseSeats, seatLabel } from './seats.js';
import { getBookableShow } from './shows.js';

export const HOLD_MINUTES = 10;

// No 0, O, 1 or I, because people read references aloud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const createReference = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

async function cancelPending(tx, condition) {
  const cancelled = await tx
    .update(bookings)
    .set({ status: 'cancelled' })
    .where(and(eq(bookings.status, 'pending'), condition))
    .returning({ id: bookings.id });
  for (const { id } of cancelled) await releaseSeats(tx, id);
  return cancelled.length > 0;
}

// Prices come only from the show, never from the request.
export async function createBooking(db, user, { showId, seatIds }) {
  return db.transaction(async (tx) => {
    // Bookings by one customer run one at a time, so they cannot hold several sets of seats for a show.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');

    const show = await getBookableShow(tx, showId);
    const chosen = await tx
      .select()
      .from(seats)
      .where(and(inArray(seats.id, seatIds), eq(seats.screenId, show.screen.id)));
    if (chosen.length !== seatIds.length) throw new HttpError(400, 'INVALID_SEATS', 'Some of these seats do not belong to this showtime.');

    await cancelPending(tx, and(eq(bookings.userId, user.id), eq(bookings.showId, showId)));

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
    return booking.id;
  });
}
