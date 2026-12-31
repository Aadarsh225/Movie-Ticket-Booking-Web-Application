import { and, asc, count, countDistinct, eq, min, sql } from 'drizzle-orm';
import { cinemas, screens, seats, shows } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { bookable, hasFreeSeats, listCinemaShows, selectShows } from './shows.js';

const details = { id: cinemas.id, name: cinemas.name, city: cinemas.city, address: cinemas.address, facilities: cinemas.facilities, phone: cinemas.phone, notice: cinemas.notice };

// As on the page of a cinema, showtimes that are sold out do not count.
const lowestPrice = sql`min(least(${shows.standardPrice}, ${shows.premiumPrice}, ${shows.reclinerPrice})) filter (where ${hasFreeSeats})`;

// With the number of different films that can be booked there, their formats, the start of the next show and the lowest price.
export function listCinemas(db) {
  const playing = selectShows(db, { cinemaId: cinemas.id, films: countDistinct(shows.movieId).as('films'), next: min(shows.startsAt).as('next'), lowestPrice: lowestPrice.as('lowest_price'), formats: sql`array_agg(distinct ${shows.format}::text)`.as('formats') }).where(bookable()).groupBy(cinemas.id).as('playing');
  return db
    .select({ ...details, films: sql`coalesce(${playing.films}, 0)`.mapWith(Number), nextShowAt: playing.next, lowestPrice: playing.lowestPrice, formats: sql`coalesce(${playing.formats}, '{}')` })
    .from(cinemas)
    .leftJoin(playing, eq(playing.cinemaId, cinemas.id))
    .where(eq(cinemas.isActive, true))
    .orderBy(asc(cinemas.city), asc(cinemas.name), asc(cinemas.id));
}

// The open screens with the seats that work.
const listScreens = (db, cinemaId) =>
  db
    .select({ id: screens.id, name: screens.name, seats: count(), wheelchairSpaces: sql`count(*) filter (where ${seats.wheelchair})`.mapWith(Number) })
    .from(screens)
    .innerJoin(seats, eq(seats.screenId, screens.id))
    .where(and(eq(screens.cinemaId, cinemaId), eq(screens.isActive, true), eq(seats.outOfOrder, false)))
    .groupBy(screens.id)
    .orderBy(asc(screens.name));

// The cinema with its screens and every show that can still be booked there.
export async function getCinema(db, id) {
  const [cinema] = await db
    .select(details)
    .from(cinemas)
    .where(and(eq(cinemas.id, id), eq(cinemas.isActive, true)));
  if (!cinema) throw new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema is not available.');
  const [halls, bookableShows] = await Promise.all([listScreens(db, id), listCinemaShows(db, id)]);
  return { ...cinema, screens: halls, shows: bookableShows };
}
