import { and, asc, countDistinct, eq, min, sql } from 'drizzle-orm';
import { cinemas, shows } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { bookable, listCinemaShows, selectShows } from './shows.js';

const details = { id: cinemas.id, name: cinemas.name, city: cinemas.city, address: cinemas.address, facilities: cinemas.facilities, phone: cinemas.phone, notice: cinemas.notice };

// With the number of different films that can be booked there, their formats and the start of the next show.
export function listCinemas(db) {
  const playing = selectShows(db, { cinemaId: cinemas.id, films: countDistinct(shows.movieId).as('films'), next: min(shows.startsAt).as('next'), formats: sql`array_agg(distinct ${shows.format}::text)`.as('formats') }).where(bookable()).groupBy(cinemas.id).as('playing');
  return db
    .select({ ...details, films: sql`coalesce(${playing.films}, 0)`.mapWith(Number), nextShowAt: playing.next, formats: sql`coalesce(${playing.formats}, '{}')` })
    .from(cinemas)
    .leftJoin(playing, eq(playing.cinemaId, cinemas.id))
    .where(eq(cinemas.isActive, true))
    .orderBy(asc(cinemas.city), asc(cinemas.name), asc(cinemas.id));
}

// The cinema with every show that can still be booked there.
export async function getCinema(db, id) {
  const [cinema] = await db
    .select(details)
    .from(cinemas)
    .where(and(eq(cinemas.id, id), eq(cinemas.isActive, true)));
  if (!cinema) throw new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema is not available.');
  return { ...cinema, shows: await listCinemaShows(db, id) };
}
