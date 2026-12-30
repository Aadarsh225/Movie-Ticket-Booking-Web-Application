import { asc, count, eq } from 'drizzle-orm';
import { deleteOrArchive } from '../../db/errors.js';
import { cinemas, seats } from '../../db/schema.js';
import { HttpError } from '../../errors.js';

const notFound = () => new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema does not exist.');

export async function listCinemas(db) {
  const [items, counts] = await Promise.all([
    db.query.cinemas.findMany({ orderBy: [asc(cinemas.city), asc(cinemas.name), asc(cinemas.id)], with: { screens: true } }),
    db.select({ screenId: seats.screenId, seatCount: count() }).from(seats).groupBy(seats.screenId),
  ]);
  const seatCounts = new Map(counts.map(({ screenId, seatCount }) => [screenId, seatCount]));
  return items.map((cinema) => ({ ...cinema, screens: cinema.screens.map((screen) => ({ ...screen, seatCount: seatCounts.get(screen.id) ?? 0 })) }));
}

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
