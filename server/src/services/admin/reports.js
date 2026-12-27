import { and, asc, count, desc, eq, gt, gte, isNull, lt, sql } from 'drizzle-orm';
import { bookings, bookingSeats, cinemas, movies, payments, screens, shows, users } from '../../db/schema.js';
import { indianDate, indianDayRange } from '../../time.js';

// Revenue is money kept: paid, not refunded, and for a booking that was confirmed.
const earned = and(eq(payments.status, 'paid'), eq(bookings.status, 'confirmed'), isNull(payments.refundRequestedAt));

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
    db.$count(shows, and(gt(shows.startsAt, new Date()), isNull(shows.cancelledAt))),
  ]);
  return { total: all, today: day, customers, activeMovies, upcomingShows };
}

// Both dates are included. Days are Indian days, counted from when the booking was confirmed.
export async function getRevenue(db, { from, to }) {
  const where = and(earned, gte(bookings.confirmedAt, indianDayRange(from).start), lt(bookings.confirmedAt, indianDayRange(to).end));
  const revenueFirst = desc(sql`sum(${payments.amount})`);
  const [[total], days, byMovie, byCinema] = await Promise.all([
    sales(db).where(where),
    sales(db, { date: sql`to_char(${bookings.confirmedAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')` })
      .where(where)
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
    sales(db, { id: movies.id, name: movies.title })
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .where(where)
      .groupBy(movies.id)
      .orderBy(revenueFirst, asc(movies.id)),
    sales(db, { id: cinemas.id, name: cinemas.name, city: cinemas.city })
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(where)
      .groupBy(cinemas.id)
      .orderBy(revenueFirst, asc(cinemas.id)),
  ]);
  return { total, days, movies: byMovie, cinemas: byCinema };
}
