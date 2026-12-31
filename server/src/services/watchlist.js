import { and, arrayContains, count, desc, eq, exists, ilike, inArray, notExists, sql } from 'drizzle-orm';
import { movies, watchlist } from '../db/schema.js';
import { getMovie, hasUpcomingShow, movieSummary, nextShowAt, nextShowId, orders, seenBy } from './movies.js';
import { containsPattern } from './search.js';

const PER_PAGE = 20;

const entry = (user, movieId) => and(eq(watchlist.userId, user.id), eq(watchlist.movieId, movieId));

// Hidden films stay saved, and return if the film does.
export async function listWatchlist(db, user, { page, bookable, unseen, genre, sort, q }) {
  const where = and(eq(watchlist.userId, user.id), eq(movies.isActive, true), bookable ? hasUpcomingShow(db) : undefined, unseen ? notExists(seenBy(db, user)) : undefined, genre ? arrayContains(movies.genres, [genre]) : undefined, q ? ilike(movies.title, containsPattern(q)) : undefined);
  const [items, [{ total }]] = await Promise.all([
    db
      .select({ ...movieSummary, nextShowAt: nextShowAt(db), nextShowId: nextShowId(db), seen: exists(seenBy(db, user)) })
      .from(watchlist)
      .innerJoin(movies, eq(movies.id, watchlist.movieId))
      .where(where)
      .orderBy(...(sort === 'next' ? [sql`${nextShowAt(db)} asc nulls last`] : (orders[sort] ?? [])), desc(watchlist.createdAt), movies.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: count() }).from(watchlist).innerJoin(movies, eq(movies.id, watchlist.movieId)).where(where),
  ]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total };
}

// The genres of all saved films, in order.
export async function savedGenres(db, user) {
  const rows = await db
    .selectDistinct({ value: sql`unnest(${movies.genres})`.as('value') })
    .from(watchlist)
    .innerJoin(movies, eq(movies.id, watchlist.movieId))
    .where(and(eq(watchlist.userId, user.id), eq(movies.isActive, true)))
    .orderBy(sql`value`);
  return rows.map((row) => row.value);
}

export async function isSaved(db, user, movieId) {
  return (await db.$count(watchlist, entry(user, movieId))) > 0;
}

export async function saveMovie(db, user, movieId) {
  await getMovie(db, movieId);
  // Someone who can already book does not need to be told that booking has opened.
  const isOpen = (await db.$count(movies, and(eq(movies.id, movieId), hasUpcomingShow(db)))) > 0;
  await db.insert(watchlist).values({ userId: user.id, movieId, awaitsOpening: !isOpen }).onConflictDoNothing();
}

export const forgetMovie = (db, user, movieId) => db.delete(watchlist).where(entry(user, movieId));
// Films hidden from the list stay saved, as the customer cannot see that they would go.
export async function forgetSeen(db, user) {
  const seen = db
    .select({ id: movies.id })
    .from(movies)
    .where(and(eq(movies.isActive, true), exists(seenBy(db, user))));
  return (await db.delete(watchlist).where(and(eq(watchlist.userId, user.id), inArray(watchlist.movieId, seen)))).rowCount;
}
