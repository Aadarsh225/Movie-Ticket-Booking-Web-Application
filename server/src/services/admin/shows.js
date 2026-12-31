import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, sql, sum } from 'drizzle-orm';
import { EXCLUSION_VIOLATION, FOREIGN_KEY_VIOLATIONS, refuse } from '../../db/errors.js';
import { bookings, bookingSeats, bookingSnacks, cinemas, movies, screens, seats, shows, users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { indianDayRange } from '../../time.js';
import { cancelBookingsOfCancelledShows } from '../payments.js';
import { MAX_ROWS, showsCsv } from './export.js';

const CLEANING_MINUTES = 15;
const MINUTE = 60_000;

// Whole paise, so from 1 rupee to 1 lakh rupees.
export const MIN_PRICE = 100;
export const MAX_PRICE = 10_000_000;

const notFound = () => new HttpError(404, 'SHOW_NOT_FOUND', 'This showtime does not exist.');
const noOverlap = (query) => refuse(EXCLUSION_VIOLATION, query, 409, 'SHOW_OVERLAP', 'Another show is using this screen at that time, including 15 minutes for cleaning.');

const priceColumns = (prices) => (prices ? { standardPrice: prices.standard, premiumPrice: prices.premium, reclinerPrice: prices.recliner } : {});

function schedule(startsAt, runtime) {
  if (startsAt <= new Date()) throw new HttpError(400, 'SHOW_IN_PAST', 'Choose a start time in the future.');
  const endsAt = new Date(startsAt.getTime() + runtime * MINUTE);
  return { startsAt, endsAt, screenFreeAt: new Date(endsAt.getTime() + CLEANING_MINUTES * MINUTE) };
}

function selectShows(db) {
  return db
    .select({
      id: shows.id,
      startsAt: shows.startsAt,
      endsAt: shows.endsAt,
      format: shows.format,
      language: shows.language,
      subtitles: shows.subtitles,
      note: shows.note,
      cancelledAt: shows.cancelledAt,
      prices: { standard: shows.standardPrice, premium: shows.premiumPrice, recliner: shows.reclinerPrice },
      movie: { id: movies.id, title: movies.title },
      screen: { id: screens.id, name: screens.name },
      cinema: { id: cinemas.id, name: cinemas.name, city: cinemas.city },
      seatCount: sql`(select count(*) from ${seats} where ${seats.screenId} = ${screens.id})`.mapWith(Number),
      soldSeats: sql`(select count(*) from seat_holds where show_id = ${shows.id} and held_until is null)`.mapWith(Number),
      // Seats of tickets that were checked in at the door.
      arrivedSeats: sql`(select count(*) from booking_seats s inner join bookings b on b.id = s.booking_id where b.show_id = ${shows.id} and b.status = 'confirmed' and b.checked_in_at is not null)`.mapWith(Number),
      // Customers who asked for an email when a seat is free again.
      waiting: sql`(select count(*) from seat_alerts where show_id = ${shows.id})`.mapWith(Number),
    })
    .from(shows)
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId));
}

function matching({ date, movieId, cinemaId, format }) {
  const day = date && indianDayRange(date);
  const conditions = [movieId && eq(shows.movieId, movieId), cinemaId && eq(screens.cinemaId, cinemaId), format && eq(shows.format, format), day && gte(shows.startsAt, day.start), day && lt(shows.startsAt, day.end)];
  // Without a date the list starts from today, because old shows are rarely wanted.
  if (!day) conditions.push(gte(shows.startsAt, new Date()));
  return and(...conditions.filter(Boolean));
}

const inOrder = (db, where) => selectShows(db).where(where).orderBy(asc(shows.startsAt), asc(shows.id));

export const exportShows = async (db, filters) => showsCsv(await inOrder(db, matching(filters)).limit(MAX_ROWS + 1));

export async function listShows(db, { page, limit, ...filters }) {
  const where = matching(filters);
  const [items, [{ total }]] = await Promise.all([
    inOrder(db, where).limit(limit).offset((page - 1) * limit),
    db.select({ total: count() }).from(shows).innerJoin(screens, eq(screens.id, shows.screenId)).where(where),
  ]);
  return { items, page, pages: Math.ceil(total / limit), total };
}

// Every open screen with what runs on it during an Indian day, including a show that began the evening before.
export async function getDayPlan(db, date) {
  const day = indianDayRange(date);
  const [halls, running] = await Promise.all([
    db
      .select({ id: screens.id, name: screens.name, isOpen: sql`${screens.isActive} and ${cinemas.isActive}`.mapWith(Boolean), cinema: { id: cinemas.id, name: cinemas.name, city: cinemas.city } })
      .from(screens)
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .orderBy(asc(cinemas.name), cinemas.id, asc(screens.name)),
    selectShows(db)
      .where(and(lt(shows.startsAt, day.end), gt(shows.endsAt, day.start), isNull(shows.cancelledAt)))
      .orderBy(asc(shows.startsAt)),
  ]);
  const items = halls.map((hall) => ({ ...hall, shows: running.filter((show) => show.screen.id === hall.id) }));
  return { items: items.filter((hall) => hall.isOpen || hall.shows.length > 0) };
}

const QUIET_HOURS = 48;
const BUSY_HOURS = 7 * 24;
const BUSY_SHARE = 0.8;
const QUIET_SHARE = 0.25;
const MAX_LISTED = 5;

const share = (show) => show.soldSeats / show.seatCount;

const bookableWithin = (db, hours) =>
  selectShows(db).where(
    and(gt(shows.startsAt, new Date()), lt(shows.startsAt, new Date(Date.now() + hours * 60 * MINUTE)), isNull(shows.cancelledAt), eq(movies.isActive, true), eq(screens.isActive, true), eq(cinemas.isActive, true)),
  );

// Shows that begin soon and have sold less than a quarter of their seats, the emptiest first.
export async function listQuietShows(db) {
  return (await bookableWithin(db, QUIET_HOURS))
    .filter((show) => share(show) < QUIET_SHARE)
    .sort((a, b) => share(a) - share(b) || a.startsAt - b.startsAt)
    .slice(0, MAX_LISTED);
}

// The fullest first, for staff who may want to add another showtime.
export async function listBusyShows(db) {
  return (await bookableWithin(db, BUSY_HOURS))
    .filter((show) => share(show) >= BUSY_SHARE)
    .sort((a, b) => share(b) - share(a) || a.startsAt - b.startsAt)
    .slice(0, MAX_LISTED);
}

export async function getShow(db, id) {
  const [show] = await selectShows(db).where(eq(shows.id, id));
  if (!show) throw notFound();
  return show;
}

// Every paid seat with its customer, in the order of the hall, and the snacks still to hand over. For staff at the door when the site cannot be reached there.
export async function getDoorList(db, id) {
  const show = await getShow(db, id);
  const items = await db
    .select({ id: seats.id, bookingId: bookings.id, label: bookingSeats.label, wheelchair: seats.wheelchair, customer: users.name, reference: bookings.reference, checkedInAt: bookings.checkedInAt })
    .from(bookingSeats)
    .innerJoin(bookings, eq(bookings.id, bookingSeats.bookingId))
    .innerJoin(users, eq(users.id, bookings.userId))
    .innerJoin(seats, eq(seats.id, bookingSeats.seatId))
    .where(and(eq(bookings.showId, id), eq(bookings.status, 'confirmed')))
    // Row Z comes before row AA.
    .orderBy(sql`length(${seats.row})`, asc(seats.row), asc(seats.number));
  const quantity = sum(bookingSnacks.quantity).mapWith(Number);
  const snacks = await db
    .select({ name: bookingSnacks.name, quantity })
    .from(bookingSnacks)
    .innerJoin(bookings, eq(bookings.id, bookingSnacks.bookingId))
    .where(and(eq(bookings.showId, id), eq(bookings.status, 'confirmed'), isNull(bookings.snacksGivenAt)))
    .groupBy(bookingSnacks.name)
    .orderBy(desc(quantity), asc(bookingSnacks.name));
  return { show, items, snacks };
}

export async function createShow(db, { movieId, screenId, startsAt, format, language, subtitles, note, prices }) {
  const id = await db.transaction(async (tx) => {
    // Conflicts with replacing the layout, so the seats cannot change while the show is added.
    const [screen] = await tx.select().from(screens).where(eq(screens.id, screenId)).for('key share');
    const cinema = screen && (await tx.query.cinemas.findFirst({ where: eq(cinemas.id, screen.cinemaId) }));
    if (!screen?.isActive || !cinema.isActive) throw new HttpError(400, 'SCREEN_NOT_AVAILABLE', 'Choose an active screen in an active cinema.');
    const movie = await tx.query.movies.findFirst({ where: and(eq(movies.id, movieId), eq(movies.isActive, true)) });
    if (!movie) throw new HttpError(400, 'MOVIE_NOT_AVAILABLE', 'Choose an active movie.');
    const seat = await tx.query.seats.findFirst({ where: eq(seats.screenId, screenId) });
    if (!seat) throw new HttpError(400, 'SCREEN_HAS_NO_SEATS', 'Add seats to this screen first.');

    const [show] = await noOverlap(tx.insert(shows).values({ movieId, screenId, format, language: language ?? movie.language, subtitles, note, ...schedule(startsAt, movie.runtime), ...priceColumns(prices) }).returning({ id: shows.id }));
    return show.id;
  });
  return getShow(db, id);
}

// Copies the shows of one Indian day to each of the days after it, without their notes, which are about that one day. Copies that do not fit are left out and counted.
export function repeatShows(db, { date, days, week, cinemaId }) {
  const period = week ? 7 : 1;
  const { start } = indianDayRange(date);
  const end = new Date(start.getTime() + period * 24 * 60 * MINUTE);
  return db.transaction(async (tx) => {
    const originals = await tx
      .select({ show: shows, runtime: movies.runtime, isOpen: sql`${movies.isActive} and ${screens.isActive} and ${cinemas.isActive}` })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(gte(shows.startsAt, start), lt(shows.startsAt, end), isNull(shows.cancelledAt), cinemaId && eq(screens.cinemaId, cinemaId)));
    if (!originals.length) throw new HttpError(400, 'NO_SHOWS_TO_REPEAT', `There are no showtimes ${week ? 'in this week' : 'on this day'} to repeat.`);

    let added = 0;
    for (let ahead = period; ahead <= days; ahead += period) {
      const copies = originals
        .map(({ show, runtime, isOpen }) => ({ show, runtime, isOpen, startsAt: new Date(show.startsAt.getTime() + ahead * 24 * 60 * MINUTE) }))
        .filter(({ isOpen, startsAt }) => isOpen && startsAt > new Date())
        .map(({ show: { movieId, screenId, format, language, subtitles, standardPrice, premiumPrice, reclinerPrice }, runtime, startsAt }) => ({ movieId, screenId, format, language, subtitles, standardPrice, premiumPrice, reclinerPrice, ...schedule(startsAt, runtime) }));
      // The rule against overlaps decides here too, so a show added at the same moment cannot collide.
      if (copies.length) added += (await tx.insert(shows).values(copies).onConflictDoNothing().returning({ id: shows.id })).length;
    }
    return { added, skipped: (originals.length * days) / period - added };
  });
}

export async function updateShow(db, id, { startsAt, prices, note, ...version }) {
  await db.transaction(async (tx) => {
    // Creating a booking needs this row too, so a booking sees either the old or the new show, never a mix.
    const [show] = await tx.select().from(shows).where(eq(shows.id, id)).for('update');
    if (!show) throw notFound();
    if (show.cancelledAt) throw new HttpError(409, 'SHOW_CANCELLED', 'This showtime was cancelled, so it cannot be changed.');
    // `version` is what customers chose the show for: its format, language and subtitles.
    if (startsAt || Object.entries(version).some(([name, value]) => value !== show[name])) {
      const active = await tx.query.bookings.findFirst({ where: and(eq(bookings.showId, id), inArray(bookings.status, ['pending', 'confirmed'])) });
      if (active) throw new HttpError(409, 'SHOW_HAS_BOOKINGS', 'Customers have booked this show, so its time, format and languages cannot change.');
    }
    let times = {};
    if (startsAt) {
      const movie = await tx.query.movies.findFirst({ where: eq(movies.id, show.movieId) });
      times = schedule(startsAt, movie.runtime);
    }
    await noOverlap(tx.update(shows).set({ ...times, ...version, note, ...priceColumns(prices) }).where(eq(shows.id, id)));
  });
  return getShow(db, id);
}

// Makes every show that begins between these Indian days dearer or cheaper, in whole rupees. Seats that are booked keep their price.
export async function changePrices(db, { from, to, cinemaId, movieId, percent }) {
  const changed = (column) => sql`least(greatest(round(${column}::numeric * ${100 + percent} / 10000) * 100, ${MIN_PRICE}), ${MAX_PRICE})::int`;
  const halls = db.select({ id: screens.id }).from(screens).where(eq(screens.cinemaId, cinemaId));
  const items = await db
    .update(shows)
    .set({ standardPrice: changed(shows.standardPrice), premiumPrice: changed(shows.premiumPrice), reclinerPrice: changed(shows.reclinerPrice) })
    .where(
      and(
        gte(shows.startsAt, indianDayRange(from).start),
        lt(shows.startsAt, indianDayRange(to).end),
        gt(shows.startsAt, new Date()),
        isNull(shows.cancelledAt),
        cinemaId ? inArray(shows.screenId, halls) : undefined,
        movieId ? eq(shows.movieId, movieId) : undefined,
      ),
    )
    .returning({ id: shows.id });
  if (!items.length) throw new HttpError(400, 'NO_SHOWS_TO_CHANGE', 'No upcoming showtimes match these choices.');
  return { changed: items.length };
}

// Withdraws a show and returns everyone's money. Safe to repeat.
export async function cancelShow(db, gateway, id) {
  await db.transaction(async (tx) => {
    // Creating a booking needs this row too, so none can be added after this.
    const [show] = await tx.select().from(shows).where(eq(shows.id, id)).for('update');
    if (!show) throw notFound();
    if (show.cancelledAt) return;
    if (show.startsAt <= new Date()) throw new HttpError(409, 'SHOW_STARTED', 'This show has already started, so it cannot be cancelled.');
    await tx.update(shows).set({ cancelledAt: new Date() }).where(eq(shows.id, id));
  });
  await cancelBookingsOfCancelledShows(db, gateway, eq(shows.id, id));
  return getShow(db, id);
}

// Withdraws every show at one cinema that still has to begin on an Indian day, for example when the power is out.
export async function cancelDay(db, gateway, { date, cinemaId }) {
  const day = indianDayRange(date);
  const halls = db.select({ id: screens.id }).from(screens).where(eq(screens.cinemaId, cinemaId));
  const ids = await db.transaction(async (tx) => {
    // As in cancelShow, no booking can be added while these rows are locked.
    const found = await tx
      .select({ id: shows.id })
      .from(shows)
      .where(and(inArray(shows.screenId, halls), gte(shows.startsAt, day.start), lt(shows.startsAt, day.end), gt(shows.startsAt, new Date()), isNull(shows.cancelledAt)))
      .orderBy(asc(shows.id))
      .for('update');
    if (!found.length) throw new HttpError(400, 'NO_SHOWS_TO_CANCEL', 'No showtime at this cinema still has to begin on this day.');
    const chosen = found.map(({ id }) => id);
    await tx.update(shows).set({ cancelledAt: new Date() }).where(inArray(shows.id, chosen));
    return chosen;
  });
  await cancelBookingsOfCancelledShows(db, gateway, inArray(shows.id, ids));
  const cinema = await db.query.cinemas.findFirst({ where: eq(cinemas.id, cinemaId) });
  return { cancelled: ids.length, cinema: cinema.name };
}

export async function removeShow(db, id) {
  const removal = db.delete(shows).where(eq(shows.id, id)).returning({ id: shows.id });
  const [show] = await refuse(FOREIGN_KEY_VIOLATIONS, removal, 409, 'SHOW_HAS_BOOKINGS', 'This show has bookings, so it cannot be deleted.');
  if (!show) throw notFound();
}
