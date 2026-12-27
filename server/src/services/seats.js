import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { seatHolds, seats } from '../db/schema.js';
import { HttpError } from '../errors.js';

export const seatLabel = (seat) => `${seat.row}${seat.number}`;

// Call inside the transaction that creates the booking: on conflict the error undoes every hold.
export async function holdSeats(tx, { showId, seatIds, bookingId, heldUntil }) {
  // Sorted so that overlapping requests wait for each other in one order instead of deadlocking.
  const ids = [...new Set(seatIds)].sort();
  const held = await tx
    .insert(seatHolds)
    .values(ids.map((seatId) => ({ showId, seatId, bookingId, heldUntil })))
    .onConflictDoUpdate({
      target: [seatHolds.showId, seatHolds.seatId],
      set: { bookingId, heldUntil },
      // Only an expired hold may be taken over. A paid seat has no end time and never matches.
      setWhere: sql`${seatHolds.heldUntil} <= now()`,
    })
    .returning({ seatId: seatHolds.seatId });

  if (held.length === ids.length) return;

  const won = new Set(held.map((row) => row.seatId));
  const taken = await tx.select().from(seats).where(inArray(seats.id, ids.filter((id) => !won.has(id))));
  const labels = taken.map(seatLabel).sort();
  throw new HttpError(409, 'SEATS_TAKEN', `No longer available: ${labels.join(', ')}. Choose different seats.`, { seats: labels });
}

// Reports only whether a seat is free, never who holds it or until when.
export async function listSeats(db, show) {
  return db
    .select({
      id: seats.id,
      row: seats.row,
      number: seats.number,
      category: seats.category,
      available: sql`${seatHolds.seatId} is null or coalesce(${seatHolds.heldUntil} <= now(), false)`.mapWith(Boolean),
    })
    .from(seats)
    .leftJoin(seatHolds, and(eq(seatHolds.seatId, seats.id), eq(seatHolds.showId, show.id)))
    .where(eq(seats.screenId, show.screen.id))
    // Length first, so row AA comes after row Z.
    .orderBy(sql`length(${seats.row})`, asc(seats.row), asc(seats.number));
}

export async function releaseSeats(tx, bookingId) {
  await tx.delete(seatHolds).where(eq(seatHolds.bookingId, bookingId));
}
