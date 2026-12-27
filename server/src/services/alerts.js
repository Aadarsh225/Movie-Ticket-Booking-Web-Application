import { and, asc, eq } from 'drizzle-orm';
import { seatAlerts, shows, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { bookable, getBookableShow, hasFreeSeats, selectShows, showWithMovie } from './shows.js';

export const alertOf = (userId, showId) => and(eq(seatAlerts.userId, userId), eq(seatAlerts.showId, showId));

export async function isWaiting(db, user, showId) {
  return (await db.$count(seatAlerts, alertOf(user.id, showId))) > 0;
}

export async function startWaiting(db, user, showId) {
  const show = await getBookableShow(db, showId);
  if (show.takenSeats < show.seatCount) throw new HttpError(409, 'SEATS_FREE', 'This showtime has free seats now. Choose yours on the map.');
  await db.insert(seatAlerts).values({ userId: user.id, showId }).onConflictDoNothing();
}

export const stopWaiting = (db, user, showId) => db.delete(seatAlerts).where(alertOf(user.id, showId));

// Who can be told now: the show can still be booked and has a free seat. The longest wait comes first.
export const listAlertsDue = (db, limit) =>
  selectShows(db, { show: showWithMovie, user: { id: users.id, name: users.name, email: users.email } })
    .innerJoin(seatAlerts, eq(seatAlerts.showId, shows.id))
    .innerJoin(users, eq(users.id, seatAlerts.userId))
    .where(and(bookable(), hasFreeSeats))
    .orderBy(asc(seatAlerts.createdAt))
    .limit(limit);
