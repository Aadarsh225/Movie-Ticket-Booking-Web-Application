import { and, asc, count, desc, eq, gt, gte, isNull, lt, sql } from 'drizzle-orm';
import { bookings, bookingSeats, cinemas, movies, payments, screens, seatHolds, seats, shows, users } from '../../db/schema.js';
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

const seating = {
  shows: count(),
  seats: sql`coalesce(sum((select count(*) from ${seats} where ${seats.screenId} = ${shows.screenId})), 0)`.mapWith(Number),
  // A paid seat is one whose hold never ends.
  sold: sql`coalesce(sum((select count(*) from ${seatHolds} where ${seatHolds.showId} = ${shows.id} and ${seatHolds.heldUntil} is null)), 0)`.mapWith(Number),
};

// How full the shows were, or are so far, that begin between these Indian days. The fullest come first.
export async function getOccupancy(db, { from, to }) {
  const where = and(isNull(shows.cancelledAt), gte(shows.startsAt, indianDayRange(from).start), lt(shows.startsAt, indianDayRange(to).end));
  const fullestFirst = sql`${seating.sold}::float / nullif(${seating.seats}, 0) desc nulls last`;
  const [byMovie, byCinema] = await Promise.all([
    db
      .select({ id: movies.id, name: movies.title, ...seating })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .where(where)
      .groupBy(movies.id)
      .orderBy(fullestFirst, asc(movies.title), asc(movies.id)),
    db
      .select({ id: cinemas.id, name: cinemas.name, city: cinemas.city, ...seating })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(where)
      .groupBy(cinemas.id)
      .orderBy(fullestFirst, asc(cinemas.name), asc(cinemas.id)),
  ]);
  // Every show belongs to one cinema, so the cinemas add up to everything.
  const sum = (field) => byCinema.reduce((all, cinema) => all + cinema[field], 0);
  return { total: { shows: sum('shows'), seats: sum('seats'), sold: sum('sold') }, movies: byMovie, cinemas: byCinema };
}
