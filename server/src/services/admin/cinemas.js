import { and, asc, count, eq, gt, isNull, max } from 'drizzle-orm';
import { deleteOrArchive } from '../../db/errors.js';
import { cinemas, screens, seats, shows } from '../../db/schema.js';
import { HttpError } from '../../errors.js';

const notFound = () => new HttpError(404, 'CINEMA_NOT_FOUND', 'This cinema does not exist.');

export async function listCinemas(db) {
  const [items, counts, plans] = await Promise.all([
    db.query.cinemas.findMany({ orderBy: [asc(cinemas.city), asc(cinemas.name), asc(cinemas.id)], with: { screens: true } }),
    db.select({ screenId: seats.screenId, seatCount: count() }).from(seats).groupBy(seats.screenId),
    db
      .select({ cinemaId: screens.cinemaId, lastShowAt: max(shows.startsAt) })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .where(and(gt(shows.startsAt, new Date()), isNull(shows.cancelledAt)))
      .groupBy(screens.cinemaId),
  ]);
  const seatCounts = new Map(counts.map(({ screenId, seatCount }) => [screenId, seatCount]));
  const plannedUntil = new Map(plans.map(({ cinemaId, lastShowAt }) => [cinemaId, lastShowAt]));
  return items.map((cinema) => ({ ...cinema, lastShowAt: plannedUntil.get(cinema.id) ?? null, screens: cinema.screens.map((screen) => ({ ...screen, seatCount: seatCounts.get(screen.id) ?? 0 })) }));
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
