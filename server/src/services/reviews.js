import { and, avg, count, desc, eq, lte } from 'drizzle-orm';
import { bookings, movies, reviews, shows, users } from '../db/schema.js';
import { HttpError } from '../errors.js';

const PER_PAGE = 10;

export async function listReviews(db, movieId, page) {
  const where = eq(reviews.movieId, movieId);
  const [rows, [{ total, average }]] = await Promise.all([
    db
      .select({ id: reviews.id, rating: reviews.rating, text: reviews.text, createdAt: reviews.createdAt, name: users.name })
      .from(reviews)
      .innerJoin(users, eq(users.id, reviews.userId))
      .where(where)
      .orderBy(desc(reviews.createdAt), reviews.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: count(), average: avg(reviews.rating).mapWith(Number) }).from(reviews).where(where),
  ]);
  // Strangers see a first name only.
  const items = rows.map(({ name, ...review }) => ({ ...review, author: name.trim().split(/\s+/)[0] }));
  return { items, page, pages: Math.ceil(total / PER_PAGE), total, average };
}

// Someone has seen a film once a show they paid for has begun.
async function hasSeen(db, user, movieId) {
  const [seen] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(eq(bookings.userId, user.id), eq(shows.movieId, movieId), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date())))
    .limit(1);
  return Boolean(seen);
}

const own = (user, movieId) => and(eq(reviews.userId, user.id), eq(reviews.movieId, movieId));

export async function ownReview(db, user, movieId) {
  const review = await db.query.reviews.findFirst({ where: own(user, movieId), columns: { rating: true, text: true } });
  return { review: review ?? null, canReview: await hasSeen(db, user, movieId) };
}

export async function saveReview(db, user, movieId, { rating, text }) {
  const movie = await db.query.movies.findFirst({ where: and(eq(movies.id, movieId), eq(movies.isActive, true)), columns: { id: true } });
  if (!movie) throw new HttpError(404, 'MOVIE_NOT_FOUND', 'This movie is not available.');
  if (!(await hasSeen(db, user, movieId))) throw new HttpError(403, 'NOT_SEEN', 'You can review a film after watching it with a ticket from this site.');
  await db
    .insert(reviews)
    .values({ movieId, userId: user.id, rating, text })
    .onConflictDoUpdate({ target: [reviews.movieId, reviews.userId], set: { rating, text, updatedAt: new Date() } });
  return ownReview(db, user, movieId);
}

export const deleteOwnReview = (db, user, movieId) => db.delete(reviews).where(own(user, movieId));

export async function removeReview(db, id) {
  const [review] = await db.delete(reviews).where(eq(reviews.id, id)).returning({ id: reviews.id });
  if (!review) throw new HttpError(404, 'REVIEW_NOT_FOUND', 'This review does not exist.');
}
