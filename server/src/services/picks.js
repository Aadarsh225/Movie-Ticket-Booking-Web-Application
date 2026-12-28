import { and, asc, desc, eq, gt, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { bookings, movies, reviews, shows, watchlist } from '../db/schema.js';
import { hasUpcomingShow, movieSummary } from './movies.js';

const MAX_PICKS = 5;

// Films to book now that share genres with those the customer has seen or saved. One they rated with 1 or 2 stars says nothing about their taste.
export async function listPicks(db, user) {
  const [seen, saved] = await Promise.all([
    db
      .selectDistinct({ id: movies.id, genres: movies.genres, liked: or(isNull(reviews.rating), gt(reviews.rating, 2)) })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .leftJoin(reviews, and(eq(reviews.movieId, movies.id), eq(reviews.userId, user.id)))
      .where(and(eq(bookings.userId, user.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date()))),
    db.select({ id: movies.id, genres: movies.genres }).from(watchlist).innerJoin(movies, eq(movies.id, watchlist.movieId)).where(eq(watchlist.userId, user.id)),
  ]);
  // A genre counts once for every film that has it.
  const tastes = [...seen.filter((film) => film.liked), ...saved].flatMap((film) => film.genres);
  if (!tastes.length) return [];

  const known = [...seen, ...saved].map((film) => film.id);
  const score = sql`(select count(*) from unnest(${sql.param(tastes)}::text[]) as taste where taste = any(${movies.genres}))`;
  return db
    .select(movieSummary)
    .from(movies)
    .where(and(eq(movies.isActive, true), hasUpcomingShow(db), notInArray(movies.id, known), gt(score, 0)))
    .orderBy(desc(score), desc(movies.popularity), asc(movies.id))
    .limit(MAX_PICKS);
}
