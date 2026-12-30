import { and, countDistinct, desc, eq, ilike, isNull, lte, max, sql, sum } from 'drizzle-orm';
import { bookings, movies, reviews, shows } from '../db/schema.js';
import { containsPattern } from './search.js';

const PER_PAGE = 20;

// Films with a paid show that has begun, the latest first. Two bookings for the same show are one visit.
// 'unrated' has only those the customer can still rate, so no film that has left the site.
export async function listSeenFilms(db, user, { page, show, sort, q }) {
  const ownReview = and(eq(reviews.movieId, movies.id), eq(reviews.userId, user.id));
  const seen = and(eq(bookings.userId, user.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date()), show === 'unrated' ? and(isNull(reviews.id), eq(movies.isActive, true)) : undefined, q ? ilike(movies.title, containsPattern(q)) : undefined);
  const visits = db
    .selectDistinct({ showId: shows.id, movieId: shows.movieId, runtime: movies.runtime })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .leftJoin(reviews, ownReview)
    .where(seen)
    .as('visits');
  const lastSeen = max(shows.startsAt);
  const [items, [{ total, minutes }]] = await Promise.all([
    db
      .select({ id: movies.id, title: movies.title, posterUrl: movies.posterUrl, isActive: movies.isActive, visits: countDistinct(shows.id), lastSeen, myRating: reviews.rating, myReview: reviews.text })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .leftJoin(reviews, ownReview)
      .where(seen)
      .groupBy(movies.id, reviews.id)
      .orderBy(...(sort === 'rating' ? [sql`${reviews.rating} desc nulls last`] : []), desc(lastSeen), movies.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: countDistinct(visits.movieId), minutes: sum(visits.runtime).mapWith(Number) }).from(visits),
  ]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total, minutes: minutes ?? 0 };
}
