import { asc, eq, sql } from 'drizzle-orm';
import { deleteOrArchive, FOREIGN_KEY_VIOLATIONS, refuse, UNIQUE_VIOLATION } from '../../db/errors.js';
import { screens, seats, shows } from '../../db/schema.js';
import { HttpError } from '../../errors.js';

const notFound = () => new HttpError(404, 'SCREEN_NOT_FOUND', 'This screen does not exist.');
const uniqueName = (query) => refuse(UNIQUE_VIOLATION, query, 409, 'SCREEN_EXISTS', 'This cinema already has a screen with that name.');

const toSeats = (screenId, rows) => rows.flatMap(({ row, category, numbers }) => numbers.map((number) => ({ screenId, row, category, number })));

export async function getScreen(db, id) {
  const screen = await db.query.screens.findFirst({
    where: eq(screens.id, id),
    with: { cinema: true, seats: { columns: { id: true, row: true, number: true, category: true }, orderBy: [sql`length(${seats.row})`, asc(seats.row), asc(seats.number)] } },
  });
  if (!screen) throw notFound();
  const show = await db.query.shows.findFirst({ where: eq(shows.screenId, id), columns: { id: true } });
  return { ...screen, layoutLocked: Boolean(show) };
}

export async function createScreen(db, { cinemaId, name, rows }) {
  const id = await db.transaction(async (tx) => {
    const insert = tx.insert(screens).values({ cinemaId, name }).returning({ id: screens.id });
    const [screen] = await refuse(FOREIGN_KEY_VIOLATIONS, uniqueName(insert), 404, 'CINEMA_NOT_FOUND', 'This cinema does not exist.');
    await tx.insert(seats).values(toSeats(screen.id, rows));
    return screen.id;
  });
  return getScreen(db, id);
}

export async function updateScreen(db, id, values) {
  const [screen] = await uniqueName(db.update(screens).set(values).where(eq(screens.id, id)).returning({ id: screens.id }));
  if (!screen) throw notFound();
  return getScreen(db, id);
}

export async function replaceLayout(db, id, rows) {
  await db.transaction(async (tx) => {
    // Adding a show needs this same row, so none can appear between the check and the change.
    const [screen] = await tx.select({ id: screens.id }).from(screens).where(eq(screens.id, id)).for('update');
    if (!screen) throw notFound();
    const show = await tx.query.shows.findFirst({ where: eq(shows.screenId, id), columns: { id: true } });
    if (show) throw new HttpError(409, 'LAYOUT_LOCKED', 'This screen already has showtimes, so its seats cannot change. Add a new screen instead.');
    await tx.delete(seats).where(eq(seats.screenId, id));
    await tx.insert(seats).values(toSeats(id, rows));
  });
  return getScreen(db, id);
}

export async function removeScreen(db, id) {
  await getScreen(db, id);
  return deleteOrArchive(
    () => db.delete(screens).where(eq(screens.id, id)),
    () => db.update(screens).set({ isActive: false }).where(eq(screens.id, id)),
  );
}
