import { and, asc, count, countDistinct, desc, eq, gt, gte, ilike, isNull, lte, max, ne, notExists, or, sql } from 'drizzle-orm';
import { FOREIGN_KEY_VIOLATIONS, refuse } from '../db/errors.js';
import { bookings, movies, reviewReports, reviews, reviewVotes, shows, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { containsPattern } from './search.js';

const PER_PAGE = 10;

const notFound = () => new HttpError(404, 'REVIEW_NOT_FOUND', 'This review does not exist.');

export const helpful = sql`(select count(*) from ${reviewVotes} where ${reviewVotes.reviewId} = ${reviews.id})`.mapWith(Number);

const orders = { newest: [], helpful: [desc(helpful)], highest: [desc(reviews.rating)], lowest: [asc(reviews.rating)] };

// Strangers see a first name only.
const firstName = (name) => name.trim().split(/\s+/)[0];

// A few good ones for the home page. One that customers reported waits until staff keep it.
export async function latestReviews(db) {
  const reported = db.select({ id: reviewReports.reviewId }).from(reviewReports).where(eq(reviewReports.reviewId, reviews.id));
  const rows = await db
    .select({ id: reviews.id, rating: reviews.rating, text: reviews.text, name: users.name, movie: { id: movies.id, title: movies.title } })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId))
    .innerJoin(movies, eq(movies.id, reviews.movieId))
    .where(and(eq(movies.isActive, true), gte(reviews.rating, 4), ne(reviews.text, ''), eq(reviews.spoiler, false), notExists(reported)))
    .orderBy(desc(reviews.createdAt), reviews.id)
    .limit(3);
  return rows.map(({ name, ...review }) => ({ ...review, author: firstName(name) }));
}

// The totals are about every review, also when only those with a chosen rating, with a text or with a word in it are listed.
export async function listReviews(db, movieId, { page, sort, rating: chosen, text, q }) {
  const where = eq(reviews.movieId, movieId);
  const isFound = q ? ilike(reviews.text, containsPattern(q)) : undefined;
  const [rows, ratings] = await Promise.all([
    db
      .select({ id: reviews.id, rating: reviews.rating, text: reviews.text, spoiler: reviews.spoiler, reply: reviews.reply, createdAt: reviews.createdAt, helpful, name: users.name })
      .from(reviews)
      .innerJoin(users, eq(users.id, reviews.userId))
      .where(and(where, chosen && eq(reviews.rating, chosen), text && ne(reviews.text, ''), isFound))
      .orderBy(...orders[sort], desc(reviews.createdAt), reviews.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ rating: reviews.rating, count: count(), written: sql`count(*) filter (where ${reviews.text} <> '')`.mapWith(Number), found: sql`count(*) filter (where ${isFound ?? sql`true`})`.mapWith(Number) }).from(reviews).where(where).groupBy(reviews.rating),
  ]);
  // How many reviews gave 1, 2, 3, 4 and 5 stars.
  const stars = [1, 2, 3, 4, 5].map((rating) => ratings.find((row) => row.rating === rating)?.count ?? 0);
  const total = stars.reduce((sum, number) => sum + number, 0);
  const average = total ? stars.reduce((sum, number, index) => sum + number * (index + 1), 0) / total : null;
  const items = rows.map(({ name, ...review }) => ({ ...review, author: firstName(name) }));
  const matching = ratings.filter((row) => !chosen || row.rating === chosen).reduce((sum, row) => sum + (q ? row.found : text ? row.written : row.count), 0);
  const written = ratings.reduce((sum, row) => sum + row.written, 0);
  return { items, page, pages: Math.ceil(matching / PER_PAGE), total, average, stars, written };
}

// Someone has seen a film once a show they paid for has begun. The start of the latest such show, or null.
async function lastSeen(db, user, movieId) {
  const [seen] = await db
    .select({ at: max(shows.startsAt) })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(eq(bookings.userId, user.id), eq(shows.movieId, movieId), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date())));
  return seen.at;
}

const own = (user, movieId) => and(eq(reviews.userId, user.id), eq(reviews.movieId, movieId));

// What the list of reviews, which is the same for everyone, cannot tell this customer. `voted` has the ids of the reviews they found helpful.
export async function ownReview(db, user, movieId) {
  const [review, seenAt, votes] = await Promise.all([
    db.query.reviews.findFirst({ where: own(user, movieId), columns: { id: true, rating: true, text: true, spoiler: true } }),
    lastSeen(db, user, movieId),
    db
      .select({ id: reviewVotes.reviewId })
      .from(reviewVotes)
      .innerJoin(reviews, eq(reviews.id, reviewVotes.reviewId))
      .where(and(eq(reviewVotes.userId, user.id), eq(reviews.movieId, movieId))),
  ]);
  return { review: review ?? null, canReview: Boolean(seenAt), lastSeen: seenAt, voted: votes.map(({ id }) => id) };
}

export async function saveReview(db, user, movieId, { rating, text, spoiler }) {
  const movie = await db.query.movies.findFirst({ where: and(eq(movies.id, movieId), eq(movies.isActive, true)), columns: { id: true } });
  if (!movie) throw new HttpError(404, 'MOVIE_NOT_FOUND', 'This movie is not available.');
  if (!(await lastSeen(db, user, movieId))) throw new HttpError(403, 'NOT_SEEN', 'You can review a film after watching it with a ticket from this site.');
  // A reply answers the words it was written for, so it goes when they change.
  const reply = sql`case when ${reviews.text} = excluded.text then ${reviews.reply} end`;
  await db
    .insert(reviews)
    .values({ movieId, userId: user.id, rating, text, spoiler })
    .onConflictDoUpdate({ target: [reviews.movieId, reviews.userId], set: { rating, text, spoiler, reply, updatedAt: new Date() } });
  return ownReview(db, user, movieId);
}

export const deleteOwnReview = (db, user, movieId) => db.delete(reviews).where(own(user, movieId));

export async function removeReview(db, id) {
  const [review] = await db.delete(reviews).where(eq(reviews.id, id)).returning({ id: reviews.id });
  if (!review) throw notFound();
}

// An empty text removes the reply.
export async function replyToReview(db, id, text) {
  const [review] = await db.update(reviews).set({ reply: text || null }).where(eq(reviews.id, id)).returning({ id: reviews.id, reply: reviews.reply });
  if (!review) throw notFound();
  return review;
}

// Saves what a customer thinks of the review of someone else.
async function judge(db, user, id, save) {
  const review = await db.query.reviews.findFirst({ where: eq(reviews.id, id), columns: { userId: true } });
  if (!review) throw notFound();
  if (review.userId === user.id) throw new HttpError(409, 'OWN_REVIEW', 'This is your own review. You can change or delete it above.');
  // The review may be removed at this very moment.
  await refuse(FOREIGN_KEY_VIOLATIONS, save, 404, 'REVIEW_NOT_FOUND', 'This review does not exist.');
}

const countVotes = (db, id) => db.$count(reviewVotes, eq(reviewVotes.reviewId, id));

export async function voteHelpful(db, user, id) {
  await judge(db, user, id, db.insert(reviewVotes).values({ reviewId: id, userId: user.id }).onConflictDoNothing());
  return { helpful: await countVotes(db, id), voted: true };
}

export async function withdrawVote(db, user, id) {
  await db.delete(reviewVotes).where(and(eq(reviewVotes.reviewId, id), eq(reviewVotes.userId, user.id)));
  return { helpful: await countVotes(db, id), voted: false };
}

// One report for each customer; a second one replaces the reason.
export async function reportReview(db, user, id, reason) {
  const save = db
    .insert(reviewReports)
    .values({ reviewId: id, userId: user.id, reason })
    .onConflictDoUpdate({ target: [reviewReports.reviewId, reviewReports.userId], set: { reason, updatedAt: new Date() } });
  await judge(db, user, id, save);
}

const staffOrders = { lowest: [asc(reviews.rating)], oldest: [asc(reviews.createdAt)] };

// 'reported' has only those that customers reported, the most reported first unless another order is chosen. 'unanswered' has those with a text and no reply.
export async function listForStaff(db, { show, q, rating, sort, page, limit }) {
  const matches = q ? or(...[movies.title, users.name, reviews.text].map((column) => ilike(column, containsPattern(q)))) : undefined;
  const where = and(show === 'unanswered' ? and(isNull(reviews.reply), ne(reviews.text, '')) : undefined, rating && eq(reviews.rating, rating), matches);
  const reports = count(reviewReports.userId);
  const [items, [{ total }]] = await Promise.all([
    db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        text: reviews.text,
        reply: reviews.reply,
        createdAt: reviews.createdAt,
        movie: { id: movies.id, title: movies.title },
        user: { id: users.id, name: users.name },
        reasons: sql`coalesce(json_agg(${reviewReports.reason} order by ${reviewReports.reason}) filter (where ${reviewReports.reason} is not null), '[]')`,
      })
      .from(reviews)
      .innerJoin(movies, eq(movies.id, reviews.movieId))
      .innerJoin(users, eq(users.id, reviews.userId))
      .leftJoin(reviewReports, eq(reviewReports.reviewId, reviews.id))
      .where(where)
      .groupBy(reviews.id, movies.id, users.id)
      .having(show === 'reported' ? gt(reports, 0) : undefined)
      .orderBy(...(staffOrders[sort] ?? (show === 'reported' ? [desc(reports)] : [])), desc(reviews.createdAt), reviews.id)
      .limit(limit)
      .offset((page - 1) * limit),
    db
      .select({ total: countDistinct(show === 'reported' ? reviewReports.reviewId : reviews.id) })
      .from(reviews)
      .innerJoin(movies, eq(movies.id, reviews.movieId))
      .innerJoin(users, eq(users.id, reviews.userId))
      .leftJoin(reviewReports, eq(reviewReports.reviewId, reviews.id))
      .where(where),
  ]);
  return { items, page, pages: Math.ceil(total / limit), total };
}

export async function keepReview(db, id) {
  if (!(await db.$count(reviews, eq(reviews.id, id)))) throw notFound();
  await db.delete(reviewReports).where(eq(reviewReports.reviewId, id));
}
