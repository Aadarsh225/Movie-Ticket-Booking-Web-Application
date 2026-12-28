import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { bookings, seatHolds, seats, users } from '../db/schema.js';
import { HttpError } from '../errors.js';

export const seatLabel = (seat) => `${seat.row}${seat.number}`;

// For people who read a list of booked seats, such as staff at the door.
export const seatName = ({ label, wheelchair }) => (wheelchair ? `${label} (wheelchair space)` : label);

export const seatsTaken = (labels) => new HttpError(409, 'SEATS_TAKEN', `No longer available: ${labels.join(', ')}. Choose different seats.`, { seats: labels });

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
      // Only an expired hold may be taken over, or a booking's own. Someone else's paid seat has no end time and never matches.
      setWhere: sql`${seatHolds.heldUntil} <= now() or ${seatHolds.bookingId} = excluded.booking_id`,
    })
    .returning({ seatId: seatHolds.seatId });

  if (held.length === ids.length) return;

  const won = new Set(held.map((row) => row.seatId));
  const taken = await tx.select().from(seats).where(inArray(seats.id, ids.filter((id) => !won.has(id))));
  throw seatsTaken(taken.map(seatLabel).sort());
}

// Reports only whether a seat is free, never who holds it or until when.
// A customer's own unpaid seats stay available to them, because booking again replaces that hold.
export async function listSeats(db, show, clerkId = null) {
  return db
    .select({
      id: seats.id,
      row: seats.row,
      number: seats.number,
      category: seats.category,
      wheelchair: seats.wheelchair,
      available: sql`not ${seats.outOfOrder} and (${seatHolds.seatId} is null or (${seatHolds.heldUntil} is not null and coalesce(${seatHolds.heldUntil} <= now() or ${users.clerkId} = ${clerkId}, false)))`.mapWith(Boolean),
    })
    .from(seats)
    .leftJoin(seatHolds, and(eq(seatHolds.seatId, seats.id), eq(seatHolds.showId, show.id)))
    .leftJoin(bookings, eq(bookings.id, seatHolds.bookingId))
    .leftJoin(users, eq(users.id, bookings.userId))
    .where(eq(seats.screenId, show.screen.id))
    // Length first, so row AA comes after row Z.
    .orderBy(sql`length(${seats.row})`, asc(seats.row), asc(seats.number));
}

export async function releaseSeats(tx, bookingId) {
  await tx.delete(seatHolds).where(eq(seatHolds.bookingId, bookingId));
}
