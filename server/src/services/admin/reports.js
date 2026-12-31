import { and, asc, count, countDistinct, desc, eq, gt, gte, isNotNull, isNull, lt, max, sql } from 'drizzle-orm';
import { bookings, bookingSeats, bookingSnacks, cinemas, movies, payments, screens, seatHolds, seats, shows, snacks, users } from '../../db/schema.js';
import { indianDate, indianDayRange } from '../../time.js';
import { states } from './movies.js';

// Money that must go back but has not yet, because the gateway refused or could not be reached.
export const refundDue = and(eq(payments.status, 'paid'), isNotNull(payments.refundRequestedAt));

// Revenue is money kept: paid, not refunded, and for a booking that was confirmed.
const earned = and(eq(payments.status, 'paid'), eq(bookings.status, 'confirmed'), isNull(payments.refundRequestedAt));

const totals = {
  revenue: sql`coalesce(sum(${payments.amount}), 0)`.mapWith(Number),
  bookings: count(),
  tickets: sql`coalesce(sum((select count(*) from ${bookingSeats} where ${bookingSeats.bookingId} = ${bookings.id})), 0)`.mapWith(Number),
};

const sales = (db, fields) => db.select({ ...fields, ...totals }).from(payments).innerJoin(bookings, eq(bookings.id, payments.bookingId));

const WEEK = 7 * 24 * 60 * 60 * 1000;

export async function getStats(db) {
  // Two full weeks up to this moment, so that a day that has only begun does not look like a bad one.
  const now = Date.now();
  const [weekStart, weekBeforeStart] = [new Date(now - WEEK), new Date(now - 2 * WEEK)];
  const today = indianDayRange(indianDate());
  const [[all], [day], [week], [weekBefore], joined, joinedBefore, customers, activeMovies, unplannedMovies, [upcoming], refundsDue] = await Promise.all([
    sales(db).where(earned),
    sales(db).where(and(earned, gte(bookings.confirmedAt, today.start), lt(bookings.confirmedAt, today.end))),
    sales(db).where(and(earned, gte(bookings.confirmedAt, weekStart))),
    sales(db).where(and(earned, gte(bookings.confirmedAt, weekBeforeStart), lt(bookings.confirmedAt, weekStart))),
    db.$count(users, and(eq(users.role, 'user'), gte(users.createdAt, weekStart))),
    db.$count(users, and(eq(users.role, 'user'), gte(users.createdAt, weekBeforeStart), lt(users.createdAt, weekStart))),
    db.$count(users, eq(users.role, 'user')),
    db.$count(movies, eq(movies.isActive, true)),
    db.$count(movies, states.unplanned(db)),
    db.select({ shows: count(), last: max(shows.startsAt) }).from(shows).where(and(gt(shows.startsAt, new Date()), isNull(shows.cancelledAt))),
    db.$count(payments, refundDue),
  ]);
  return { total: all, today: day, week: { ...week, customers: joined }, weekBefore: { ...weekBefore, customers: joinedBefore }, customers, activeMovies, unplannedMovies, upcomingShows: upcoming.shows, lastShowAt: upcoming.last, refundsDue };
}

// How many Indian days before the show the booking was confirmed, in five steps from the same day to more than a week.
const indianDay = (column) => sql`(${column} at time zone 'Asia/Kolkata')::date`;
const daysBefore = sql`${indianDay(bookings.startsAt)} - ${indianDay(bookings.confirmedAt)}`;
const howEarly = sql`case when ${daysBefore} < 1 then 0 when ${daysBefore} < 2 then 1 when ${daysBefore} < 4 then 2 when ${daysBefore} < 8 then 3 else 4 end`.mapWith(Number);

// Both dates are included. Days are Indian days, counted from when the booking was confirmed.
export async function getRevenue(db, { from, to }) {
  const [{ start }, { end }] = [indianDayRange(from), indianDayRange(to)];
  const within = (first, last) => and(earned, gte(bookings.confirmedAt, first), lt(bookings.confirmedAt, last));
  const where = within(start, end);
  // As many days just before. Dates that are not over yet are compared with the same part of the ones before.
  const earlier = (instant) => new Date(instant - (end - start));
  const revenueFirst = desc(sql`sum(${payments.amount})`);
  const [[total], [before], snackItems, seatTypes, leadTimes, payTimes, [people], [returned], days, byFormat, byLanguage, byMovie, byCinema] = await Promise.all([
    sales(db).where(where),
    sales(db).where(within(earlier(start), earlier(Math.min(end, Date.now())))),
    // At the prices of the menu, before any promo code, which is for the whole booking.
    db
      .select({ id: snacks.id, name: snacks.name, quantity: sql`sum(${bookingSnacks.quantity})`.mapWith(Number), worth: sql`sum(${bookingSnacks.price} * ${bookingSnacks.quantity})`.mapWith(Number) })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .innerJoin(bookingSnacks, eq(bookingSnacks.bookingId, bookings.id))
      .innerJoin(snacks, eq(snacks.id, bookingSnacks.snackId))
      .where(where)
      .groupBy(snacks.id)
      .orderBy(sql`4 desc`, asc(snacks.name)),
    // At the price of each seat, also before any promo code.
    db
      .select({ category: bookingSeats.category, tickets: count(), worth: sql`sum(${bookingSeats.price})`.mapWith(Number) })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .innerJoin(bookingSeats, eq(bookingSeats.bookingId, bookings.id))
      .where(where)
      .groupBy(bookingSeats.category)
      .orderBy(asc(bookingSeats.category)),
    sales(db, { id: howEarly }).where(where).groupBy(sql`1`).orderBy(sql`1`),
    sales(db, { id: partOfDay(bookings.confirmedAt) }).where(where).groupBy(sql`1`).orderBy(inOrderOfDay(partOfDay(bookings.confirmedAt))),
    // Everyone who paid in these dates, and those of them with a booking from before.
    db
      .select({
        all: countDistinct(bookings.userId),
        known: sql`count(distinct ${bookings.userId}) filter (where exists (select 1 from bookings b where b.user_id = ${bookings.userId} and b.status = 'confirmed' and b.confirmed_at < ${start.toISOString()}::timestamptz))`.mapWith(Number),
      })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .where(where),
    // Money that went back in these dates, also for bookings of earlier ones.
    db
      .select({ count: count(), amount: sql`coalesce(sum(${payments.amount}), 0)`.mapWith(Number) })
      .from(payments)
      .where(and(eq(payments.status, 'refunded'), gte(payments.refundRequestedAt, start), lt(payments.refundRequestedAt, end))),
    sales(db, { date: sql`to_char(${bookings.confirmedAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')` })
      .where(where)
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
    // In the order of the type: 2D, 3D, then IMAX.
    sales(db, { id: shows.format }).innerJoin(shows, eq(shows.id, bookings.showId)).where(where).groupBy(shows.format).orderBy(shows.format),
    sales(db, { id: shows.language }).innerJoin(shows, eq(shows.id, bookings.showId)).where(where).groupBy(shows.language).orderBy(revenueFirst, asc(shows.language)),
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
  return { total, before, snacks: snackItems.reduce((sum, item) => sum + item.worth, 0), snackItems, seatTypes, leadTimes, payTimes, customers: people, refunds: returned.count, refundedAmount: returned.amount, days, formats: byFormat, languages: byLanguage, movies: byMovie, cinemas: byCinema };
}

const seating = {
  shows: count(),
  seats: sql`coalesce(sum((select count(*) from ${seats} where ${seats.screenId} = ${shows.screenId})), 0)`.mapWith(Number),
  // A paid seat is one whose hold never ends.
  sold: sql`coalesce(sum((select count(*) from ${seatHolds} where ${seatHolds.showId} = ${shows.id} and ${seatHolds.heldUntil} is null)), 0)`.mapWith(Number),
};

// The same borders as the time filter that customers use; night is before 5 in the morning and from 9 in the evening.
const indianStart = sql`${shows.startsAt} at time zone 'Asia/Kolkata'`;
const partOfDay = (instant) => {
  const hour = sql`extract(hour from ${instant} at time zone 'Asia/Kolkata')`;
  return sql`case when ${hour} < 5 then 'night' when ${hour} < 12 then 'morning' when ${hour} < 17 then 'afternoon' when ${hour} < 21 then 'evening' else 'night' end`;
};
const inOrderOfDay = (part) => sql`array_position(array['morning', 'afternoon', 'evening', 'night'], ${part})`;
const timeOfDay = partOfDay(shows.startsAt);

// How full the shows were, or are so far, that begin between these Indian days. The fullest come first.
export async function getOccupancy(db, { from, to }) {
  const where = and(isNull(shows.cancelledAt), gte(shows.startsAt, indianDayRange(from).start), lt(shows.startsAt, indianDayRange(to).end));
  const fullestFirst = sql`${seating.sold}::float / nullif(${seating.seats}, 0) desc nulls last`;
  // The screens are joined because the counts need the names of their tables, which Drizzle leaves out of a query on one table.
  const groupedBy = (part) =>
    db
      .select({ id: part, ...seating })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .where(where)
      .groupBy(sql`1`);
  const [[attendance], weekdays, times, formats, languages, byScreen, byMovie, byCinema] = await Promise.all([
    // Tickets of shows that are over, and how many of them were checked in.
    db
      .select({ sold: count(), arrived: count(bookings.checkedInAt) })
      .from(bookingSeats)
      .innerJoin(bookings, eq(bookings.id, bookingSeats.bookingId))
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .where(and(where, eq(bookings.status, 'confirmed'), lt(shows.endsAt, new Date()))),
    // From 1 for Monday to 7 for Sunday.
    groupedBy(sql`extract(isodow from ${indianStart})`.mapWith(Number)).orderBy(sql`1`),
    groupedBy(timeOfDay).orderBy(inOrderOfDay(timeOfDay)),
    // In the order of the type: 2D, 3D, then IMAX.
    groupedBy(shows.format).orderBy(shows.format),
    groupedBy(shows.language).orderBy(fullestFirst, asc(shows.language)),
    db
      .select({ id: screens.id, name: screens.name, cinema: cinemas.name, ...seating })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(where)
      .groupBy(screens.id, cinemas.id)
      .orderBy(fullestFirst, asc(cinemas.name), asc(screens.name), asc(screens.id)),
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
  return { total: { shows: sum('shows'), seats: sum('seats'), sold: sum('sold') }, attendance, weekdays, times, formats, languages, screens: byScreen, movies: byMovie, cinemas: byCinema };
}
