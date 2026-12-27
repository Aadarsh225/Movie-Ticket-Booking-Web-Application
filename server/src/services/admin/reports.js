import { and, count, eq, gt, gte, lt, sql } from 'drizzle-orm';
import { bookings, bookingSeats, movies, payments, shows, users } from '../../db/schema.js';
import { indianDate, indianDayRange } from '../../time.js';

// Revenue is money kept: paid, not refunded, and for a booking that was confirmed.
const earned = and(eq(payments.status, 'paid'), eq(bookings.status, 'confirmed'));

const totals = {
  revenue: sql`coalesce(sum(${payments.amount}), 0)`.mapWith(Number),
  bookings: count(),
  tickets: sql`coalesce(sum((select count(*) from ${bookingSeats} where ${bookingSeats.bookingId} = ${bookings.id})), 0)`.mapWith(Number),
};

const sales = (db, fields) => db.select({ ...fields, ...totals }).from(payments).innerJoin(bookings, eq(bookings.id, payments.bookingId));

export async function getStats(db) {
  const today = indianDayRange(indianDate());
  const [[all], [day], customers, activeMovies, upcomingShows] = await Promise.all([
    sales(db).where(earned),
    sales(db).where(and(earned, gte(bookings.confirmedAt, today.start), lt(bookings.confirmedAt, today.end))),
    db.$count(users, eq(users.role, 'user')),
    db.$count(movies, eq(movies.isActive, true)),
    db.$count(shows, gt(shows.startsAt, new Date())),
  ]);
  return { total: all, today: day, customers, activeMovies, upcomingShows };
}
