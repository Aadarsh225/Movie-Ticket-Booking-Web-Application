import { and, avg, count, desc, eq, getTableColumns, ilike, inArray, isNull, not, or, sql } from 'drizzle-orm';
import { deleteOrArchive, refuse, UNIQUE_VIOLATION } from '../../db/errors.js';
import { movies, reviews, watchlist } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { hasUpcomingShow, upcomingShows } from '../movies.js';
import { containsPattern } from '../search.js';

const notFound = () => new HttpError(404, 'MOVIE_NOT_FOUND', 'This movie does not exist.');
const unique = (query) => refuse(UNIQUE_VIOLATION, query, 409, 'MOVIE_EXISTS', 'This TMDB movie has already been added.');

export const states = {
  // Customers see these films but cannot book them.
  unplanned: (db) => and(eq(movies.isActive, true), not(hasUpcomingShow(db))),
  featured: () => eq(movies.isFeatured, true),
  hidden: () => eq(movies.isActive, false),
  // What customers miss most on the page of a film.
  incomplete: () => or(isNull(movies.posterUrl), isNull(movies.certificate), eq(movies.overview, '')),
};

// The order for each choice, from the columns that listAllMovies adds.
export const sorts = {
  wanted: ({ savedBy }) => desc(savedBy),
  // Hidden films need no showtimes, so they come last.
  fewest: ({ upcomingShows }) => sql`${movies.isActive} desc, ${upcomingShows} asc`,
  best: ({ stars }) => sql`${stars} desc nulls last`,
  worst: ({ stars }) => sql`${stars} asc nulls last`,
};

export async function listAllMovies(db, { q, state, sort, page, limit }) {
  const saved = db.select({ movieId: watchlist.movieId, people: count().as('people') }).from(watchlist).groupBy(watchlist.movieId).as('saved');
  const reviewed = db.select({ movieId: reviews.movieId, stars: avg(reviews.rating).as('stars'), written: count().as('written') }).from(reviews).groupBy(reviews.movieId).as('reviewed');
  const added = {
    savedBy: sql`coalesce(${saved.people}, 0)`.mapWith(Number),
    // The average of our customers; `rating` is the one from TMDB.
    stars: sql`${reviewed.stars}`.mapWith(Number),
    upcomingShows: upcomingShows(db),
    reviewCount: sql`coalesce(${reviewed.written}, 0)`.mapWith(Number),
  };
  const where = and(q ? ilike(movies.title, containsPattern(q)) : undefined, states[state]?.(db));
  const [items, [{ total }]] = await Promise.all([
    db
      .select({ ...getTableColumns(movies), ...added })
      .from(movies)
      .leftJoin(saved, eq(saved.movieId, movies.id))
      .leftJoin(reviewed, eq(reviewed.movieId, movies.id))
      .where(where)
      .orderBy(...(sort ? [sorts[sort](added)] : []), desc(movies.createdAt), movies.id)
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ total: count() }).from(movies).where(where),
  ]);
  return { items, page, pages: Math.ceil(total / limit), total };
}

export async function getAnyMovie(db, id) {
  const movie = await db.query.movies.findFirst({ where: eq(movies.id, id) });
  if (!movie) throw notFound();
  return movie;
}

export async function createMovie(db, values) {
  const [movie] = await unique(db.insert(movies).values(values).returning());
  return movie;
}

// Our own ids of films that came from TMDB, by their TMDB id.
export async function findImported(db, tmdbIds) {
  const rows = await db.select({ id: movies.id, tmdbId: movies.tmdbId }).from(movies).where(inArray(movies.tmdbId, tmdbIds));
  return new Map(rows.map((row) => [row.tmdbId, row.id]));
}

export async function updateMovie(db, id, values) {
  const [movie] = await unique(db.update(movies).set(values).where(eq(movies.id, id)).returning());
  if (!movie) throw notFound();
  return movie;
}

export async function removeMovie(db, id) {
  await getAnyMovie(db, id);
  return deleteOrArchive(
    () => db.delete(movies).where(eq(movies.id, id)),
    () => db.update(movies).set({ isActive: false, isFeatured: false }).where(eq(movies.id, id)),
  );
}
