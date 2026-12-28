import { and, countDistinct, desc, eq, lte, max, sum } from 'drizzle-orm';
import { bookings, movies, reviews, shows } from '../db/schema.js';

const PER_PAGE = 20;

// Films with a paid show that has begun, the latest first. Two bookings for the same show are one visit.
export async function listSeenFilms(db, user, page) {
  const seen = and(eq(bookings.userId, user.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date()));
  const visits = db
    .selectDistinct({ showId: shows.id, movieId: shows.movieId, runtime: movies.runtime })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .where(seen)
    .as('visits');
  const lastSeen = max(shows.startsAt);
  const [items, [{ total, minutes }]] = await Promise.all([
    db
      .select({ id: movies.id, title: movies.title, posterUrl: movies.posterUrl, isActive: movies.isActive, visits: countDistinct(shows.id), lastSeen, myRating: reviews.rating })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .leftJoin(reviews, and(eq(reviews.movieId, movies.id), eq(reviews.userId, user.id)))
      .where(seen)
      .groupBy(movies.id, reviews.id)
      .orderBy(desc(lastSeen), movies.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: countDistinct(visits.movieId), minutes: sum(visits.runtime).mapWith(Number) }).from(visits),
  ]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total, minutes: minutes ?? 0 };
}
