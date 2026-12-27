import { asc, eq } from 'drizzle-orm';
import { deleteOrArchive } from '../../db/errors.js';
import { cinemas } from '../../db/schema.js';
import { HttpError } from '../../errors.js';

const notFound = () => new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema does not exist.');

export const listCinemas = (db) => db.query.cinemas.findMany({ orderBy: [asc(cinemas.city), asc(cinemas.name), asc(cinemas.id)], with: { screens: true } });

export async function getCinema(db, id) {
  const cinema = await db.query.cinemas.findFirst({ where: eq(cinemas.id, id), with: { screens: true } });
  if (!cinema) throw notFound();
  return cinema;
}

export async function createCinema(db, values) {
  const [cinema] = await db.insert(cinemas).values(values).returning();
  return cinema;
}

export async function updateCinema(db, id, values) {
  const [cinema] = await db.update(cinemas).set(values).where(eq(cinemas.id, id)).returning();
  if (!cinema) throw notFound();
  return cinema;
}

export async function removeCinema(db, id) {
  await getCinema(db, id);
  return deleteOrArchive(
    () => db.delete(cinemas).where(eq(cinemas.id, id)),
    () => db.update(cinemas).set({ isActive: false }).where(eq(cinemas.id, id)),
  );
}
