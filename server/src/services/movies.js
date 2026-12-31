import { and, arrayContains, arrayOverlaps, asc, count, countDistinct, desc, eq, exists, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, max, min, ne, notExists, or, sql } from 'drizzle-orm';
import { bookings, bookingSeats, cinemas, movies, reviews, screens, shows, watchlist } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { indianDate, indianDayRange } from '../time.js';
import { containsPattern } from './search.js';

export const movieSummary = {
  id: movies.id,
  title: movies.title,
  genres: movies.genres,
  runtime: movies.runtime,
  language: movies.language,
  releaseDate: movies.releaseDate,
  rating: movies.rating,
  certificate: movies.certificate,
  posterUrl: movies.posterUrl,
  backdropUrl: movies.backdropUrl,
  overview: movies.overview,
};

export const orders = {
  popular: [desc(movies.popularity)],
  newest: [desc(movies.releaseDate)],
  soonest: [asc(movies.releaseDate)],
  title: [asc(movies.title)],
  shortest: [asc(movies.runtime), asc(movies.title)],
  longest: [desc(movies.runtime), asc(movies.title)],
  rating: [sql`${movies.rating} desc nulls last`],
  // By the number of watchlists they are on.
  wanted: [sql`(select count(*) from ${watchlist} where ${watchlist.movieId} = ${movies.id}) desc`, desc(movies.popularity)],
  // By the reviews written here. Of equal films, the one with the most reviews.
  viewers: [sql`(select avg(${reviews.rating}) from ${reviews} where ${reviews.movieId} = ${movies.id}) desc nulls last`, sql`(select count(*) from ${reviews} where ${reviews.movieId} = ${movies.id}) desc`],
};

// The marks that suit a child of this age without a parent; 'all' is for every age. A film without a mark is never included.
export const suitableFor = {
  all: ['U'],
  7: ['U', 'UA 7+'],
  13: ['U', 'UA 7+', 'UA', 'UA 13+'],
  16: ['U', 'UA 7+', 'UA', 'UA 13+', 'UA 16+'],
};

// Running times in minutes.
export const lengths = { 90: lte(movies.runtime, 90), 120: lte(movies.runtime, 120), long: gt(movies.runtime, 120) };

// With a date, only shows that begin on that Indian day count; with a city, only those in its cinemas; with a format or subtitles, only those shown with them; with a facility, only those in cinemas that have it.
const canBeBooked = () => and(eq(shows.movieId, movies.id), gt(shows.startsAt, new Date()), isNull(shows.cancelledAt), eq(screens.isActive, true), eq(cinemas.isActive, true));

// For use in a query about movies. `pick` is min, max or count.
const showAt = (db, pick) =>
  db
    .select({ at: pick(shows.startsAt) })
    .from(shows)
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
    .where(canBeBooked());

export const nextShowAt = (db) => sql`${showAt(db, min)}`.mapWith(shows.startsAt);

// The show that begins then.
export const nextShowId = (db) =>
  sql`${db
    .select({ id: shows.id })
    .from(shows)
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
    .where(canBeBooked())
    .orderBy(asc(shows.startsAt), asc(shows.id))
    .limit(1)}`;

export const upcomingShows = (db) => sql`${showAt(db, count)}`.mapWith(Number);

export function hasUpcomingShow(db, { date, city, format, subtitles, facility } = {}) {
  const day = date && indianDayRange(date);
  return exists(
    db
      .select({ one: sql`1` })
      .from(shows)
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(canBeBooked(), day && gte(shows.startsAt, day.start), day && lt(shows.startsAt, day.end), city ? eq(cinemas.city, city) : undefined, format && eq(shows.format, format), subtitles ? eq(shows.subtitles, subtitles) : undefined, facility && arrayContains(cinemas.facilities, [facility]))),
  );
}

// Paid tickets of the last 7 days that were not cancelled.
const soldThisWeek = sql`(select count(*) from ${bookingSeats} inner join ${bookings} on ${bookings.id} = ${bookingSeats.bookingId} inner join ${shows} on ${shows.id} = ${bookings.showId} where ${shows.movieId} = ${movies.id} and ${bookings.status} = 'confirmed' and ${bookings.confirmedAt} > now() - interval '7 days')`;

const hasActorLike = (q) => sql`exists (select from jsonb_array_elements(${movies.cast}) as person where person ->> 'name' ilike ${containsPattern(q)})`;

// Someone has seen a film once a show they paid for has begun.
export const seenBy = (db, user) =>
  db
    .select({ one: sql`1` })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(eq(bookings.userId, user.id), eq(shows.movieId, movies.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date())));

export async function listMovies(db, { q, person, genre, language, age, length, year, rated, date, city, format, subtitles, facility, section, trailer, unseen, sort, page, limit }, user) {
  // Only undefined conditions are skipped by and(); false would become part of the query.
  const conditions = [
    eq(movies.isActive, true),
    q && or(ilike(movies.title, containsPattern(q)), hasActorLike(q)),
    // The exact name, as the cast list of a film links to it.
    person && sql`${movies.cast} @> ${JSON.stringify([{ name: person }])}::jsonb`,
    genre && arrayContains(movies.genres, [genre]),
    language && eq(movies.language, language),
    age && inArray(movies.certificate, suitableFor[age]),
    length && lengths[length],
    year && and(gte(movies.releaseDate, `${year}-01-01`), lte(movies.releaseDate, `${year}-12-31`)),
    // Films without a rating are left out.
    rated && gte(movies.rating, rated),
    trailer && isNotNull(movies.trailerUrl),
    unseen && notExists(seenBy(db, user)),
    (date || city || format || subtitles || facility) && hasUpcomingShow(db, { date, city, format, subtitles, facility }),
    section === 'featured' && eq(movies.isFeatured, true),
    section === 'now-showing' && hasUpcomingShow(db),
    section === 'best-sellers' && and(hasUpcomingShow(db), gt(soldThisWeek, 0)),
    // Without any show there is no last one, so such films are left out.
    section === 'last-chance' && sql`${showAt(db, max)} < now() + interval '3 days'`,
    section === 'upcoming' && gt(movies.releaseDate, indianDate()),
  ];
  const where = and(...conditions.filter(Boolean));
  // Among best sellers, popular means tickets sold here.
  const order = section === 'best-sellers' && sort === 'popular' ? [desc(soldThisWeek)] : orders[sort];

  const [items, [{ total }]] = await Promise.all([
    db
      .select(movieSummary)
      .from(movies)
      .where(where)
      // The id makes the order stable, so no movie repeats or goes missing between pages.
      .orderBy(...order, asc(movies.id))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ total: count() }).from(movies).where(where),
  ]);

  return { items, page, pages: Math.ceil(total / limit), total };
}

export async function movieFilters(db) {
  const active = eq(movies.isActive, true);
  const [genres, languages, years, subtitles, cities] = await Promise.all([
    db.selectDistinct({ value: sql`unnest(${movies.genres})`.as('value') }).from(movies).where(active).orderBy(sql`value`),
    db.selectDistinct({ value: movies.language }).from(movies).where(active).orderBy(movies.language),
    db.selectDistinct({ value: sql`extract(year from ${movies.releaseDate})::int`.as('value') }).from(movies).where(active).orderBy(sql`value desc`),
    db
      .selectDistinct({ value: shows.subtitles })
      .from(shows)
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .where(and(active, canBeBooked(), isNotNull(shows.subtitles)))
      .orderBy(shows.subtitles),
    db.selectDistinct({ value: cinemas.city }).from(cinemas).where(eq(cinemas.isActive, true)).orderBy(cinemas.city),
  ]);
  return { genres: genres.map((row) => row.value), languages: languages.map((row) => row.value), years: years.map((row) => row.value), subtitles: subtitles.map((row) => row.value), cities: cities.map((row) => row.value) };
}

export async function getMovie(db, id) {
  const movie = await db.query.movies.findFirst({
    where: and(eq(movies.id, id), eq(movies.isActive, true)),
    columns: { isActive: false, createdAt: false, updatedAt: false },
    extras: {
      // How many people have it on their watchlist.
      savedBy: sql`(select count(*) from watchlist w where w.movie_id = ${movies.id})::int`.as('saved_by'),
      // What viewers of this site think: null without reviews. Drizzle would leave out the name of the table, and reviews have an id too.
      stars: sql`(select avg(r.rating) from reviews r where r.movie_id = movies.id)::float`.as('stars'),
      reviewCount: sql`(select count(*) from reviews r where r.movie_id = movies.id)::int`.as('review_count'),
    },
  });
  if (!movie) throw new HttpError(404, 'MOVIE_NOT_FOUND', 'This movie is not available.');
  return movie;
}

// The first show of a film that can still be booked, at any cinema, or null.
export async function findNextShow(db, id) {
  const [show] = await db
    .select({ id: shows.id, startsAt: shows.startsAt, cinema: cinemas.name, city: cinemas.city })
    .from(shows)
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
    .where(and(eq(movies.id, id), canBeBooked()))
    .orderBy(asc(shows.startsAt), asc(shows.id))
    .limit(1);
  return show ?? null;
}

// Films that share a genre: the most genres in common first, then the same language, then the most popular.
export async function listSimilar(db, id) {
  const { genres, language } = await getMovie(db, id);
  if (!genres.length) return [];
  const shared = sql`cardinality(array(select unnest(${movies.genres}) intersect select unnest(${sql.param(genres)}::text[])))`;
  return db
    .select(movieSummary)
    .from(movies)
    .where(and(eq(movies.isActive, true), ne(movies.id, id), arrayOverlaps(movies.genres, genres)))
    .orderBy(desc(shared), desc(eq(movies.language, language)), desc(movies.popularity), asc(movies.id))
    .limit(5);
}

// Other films that people who saw this one have seen too, the most seen first. One shared viewer is no pattern, and could be recognised.
export async function listAlsoSeen(db, id) {
  const paidAndBegun = and(eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date()));
  const viewers = db
    .select({ id: bookings.userId })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(eq(shows.movieId, id), paidAndBegun));
  const people = countDistinct(bookings.userId);
  return db
    .select(movieSummary)
    .from(movies)
    .innerJoin(shows, eq(shows.movieId, movies.id))
    .innerJoin(bookings, eq(bookings.showId, shows.id))
    .where(and(eq(movies.isActive, true), ne(movies.id, id), paidAndBegun, inArray(bookings.userId, viewers)))
    .groupBy(movies.id)
    .having(gte(people, 2))
    .orderBy(desc(people), desc(movies.popularity), asc(movies.id))
    .limit(5);
}
