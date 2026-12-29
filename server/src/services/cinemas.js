import { and, asc, eq } from 'drizzle-orm';
import { cinemas } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { listCinemaShows } from './shows.js';

const details = { id: cinemas.id, name: cinemas.name, city: cinemas.city, address: cinemas.address, facilities: cinemas.facilities, phone: cinemas.phone, notice: cinemas.notice };

export const listCinemas = (db) => db.select(details).from(cinemas).where(eq(cinemas.isActive, true)).orderBy(asc(cinemas.city), asc(cinemas.name), asc(cinemas.id));

// The cinema with every show that can still be booked there.
export async function getCinema(db, id) {
  const [cinema] = await db
    .select(details)
    .from(cinemas)
    .where(and(eq(cinemas.id, id), eq(cinemas.isActive, true)));
  if (!cinema) throw new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema is not available.');
  return { ...cinema, shows: await listCinemaShows(db, id) };
}
