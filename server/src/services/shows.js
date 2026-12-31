import { and, asc, eq, gt, gte, isNull, lt, sql } from 'drizzle-orm';
import { cinemas, movies, screens, seatHolds, seats, shows } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDayRange } from '../time.js';
import { getMovie } from './movies.js';

const showDetails = {
  id: shows.id,
  startsAt: shows.startsAt,
  endsAt: shows.endsAt,
  format: shows.format,
  language: shows.language,
  subtitles: shows.subtitles,
  note: shows.note,
  prices: { standard: shows.standardPrice, premium: shows.premiumPrice, recliner: shows.reclinerPrice },
  screen: { id: screens.id, name: screens.name },
  // Seats out of order count neither here nor as taken.
  seatCount: sql`(select count(*) from ${seats} where ${seats.screenId} = ${screens.id} and not ${seats.outOfOrder})`.mapWith(Number),
  // Paid seats have no end time; an unpaid hold counts until its time is up.
  takenSeats: sql`(select count(*) from ${seatHolds} inner join ${seats} on ${seats.id} = ${seatHolds.seatId} where ${seatHolds.showId} = ${shows.id} and not ${seats.outOfOrder} and (${seatHolds.heldUntil} is null or ${seatHolds.heldUntil} > now()))`.mapWith(Number),
  freeWheelchairSpaces: sql`(select count(*) from ${seats} where ${seats.screenId} = ${screens.id} and ${seats.wheelchair} and not ${seats.outOfOrder} and not exists (select from ${seatHolds} where ${seatHolds.showId} = ${shows.id} and ${seatHolds.seatId} = ${seats.id} and (${seatHolds.heldUntil} is null or ${seatHolds.heldUntil} > now())))`.mapWith(Number),
  cinema: { id: cinemas.id, name: cinemas.name, city: cinemas.city, address: cinemas.address, notice: cinemas.notice },
};

// A show can be booked until it starts, unless it was cancelled, while its movie, screen and cinema are active.
export function bookable() {
  return and(gt(shows.startsAt, new Date()), isNull(shows.cancelledAt), eq(movies.isActive, true), eq(screens.isActive, true), eq(cinemas.isActive, true));
}

export function selectShows(db, columns) {
  return db
    .select(columns)
    .from(shows)
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId));
}

export async function listMovieShows(db, movieId, date) {
  await getMovie(db, movieId);
  const day = date && indianDayRange(date);
  const onDay = day ? and(gte(shows.startsAt, day.start), lt(shows.startsAt, day.end)) : undefined;
  return selectShows(db, showDetails)
    .where(and(eq(shows.movieId, movieId), bookable(), onDay))
    .orderBy(asc(shows.startsAt), asc(cinemas.name), asc(shows.id));
}

export const hasFreeSeats = sql`${showDetails.seatCount} > ${showDetails.takenSeats}`;

const SOON = 3 * 60 * 60 * 1000;
const MAX_SOON = 6;

export const showWithMovie = {
  ...showDetails,
  movie: { id: movies.id, title: movies.title, posterUrl: movies.posterUrl, runtime: movies.runtime, language: movies.language, certificate: movies.certificate },
};

export const listCinemaShows = (db, cinemaId) =>
  selectShows(db, showWithMovie)
    .where(and(eq(cinemas.id, cinemaId), bookable()))
    .orderBy(asc(shows.startsAt), asc(shows.id));

// What someone can still catch now, in one city or everywhere.
export const listSoonShows = (db, city) =>
  selectShows(db, showWithMovie)
    .where(and(bookable(), lt(shows.startsAt, new Date(Date.now() + SOON)), hasFreeSeats, city ? eq(cinemas.city, city) : undefined))
    .orderBy(asc(shows.startsAt), asc(shows.id))
    .limit(MAX_SOON);

export async function getBookableShow(db, id) {
  const [show] = await selectShows(db, showWithMovie).where(and(eq(shows.id, id), bookable()));
  if (!show) throw new HttpError(404, 'SHOW_NOT_AVAILABLE', 'This showtime is no longer available. Choose another one.');
  return show;
}
