import { and, asc, count, desc, eq, exists, gte, ilike, isNotNull, isNull, lt, notExists, or, sql, sum } from 'drizzle-orm';
import { bookings, movies, reviews, shows, users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { bookingView, present } from '../bookings.js';
import { listOwnMessages } from '../messages.js';
import { containsPattern } from '../search.js';
import { MAX_ROWS, usersCsv } from './export.js';

const userNotFound = () => new HttpError(404, 'USER_NOT_FOUND', 'This user does not exist.');
const view = { id: users.id, name: users.name, email: users.email, imageUrl: users.imageUrl, role: users.role, blockedAt: users.blockedAt, createdAt: users.createdAt };

// How many paid bookings of a customer are over without a check-in.
const countMissed = (db, userId) =>
  db
    .select({ count: count() })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(eq(bookings.userId, userId), eq(bookings.status, 'confirmed'), isNull(bookings.checkedInAt), lt(shows.endsAt, new Date())));

// The users that match a search and a group, in the chosen order.
function found(db, { q, group, sort }) {
  // Refunded bookings are not confirmed, so they do not count.
  const paid = db.select({ userId: bookings.userId, amount: sum(bookings.total).as('amount') }).from(bookings).where(eq(bookings.status, 'confirmed')).groupBy(bookings.userId).as('paid');
  const spent = sql`coalesce(${paid.amount}, 0)`.mapWith(Number);
  // Otherwise administrators come first.
  const orders = { spent: [desc(spent)], newest: [], name: [asc(users.name)] };
  const paidBookings = (condition) => db.select({ one: sql`1` }).from(bookings).where(and(eq(bookings.userId, users.id), eq(bookings.status, 'confirmed'), condition));
  const where = and(
    q ? or(ilike(users.name, containsPattern(q)), ilike(users.email, containsPattern(q))) : undefined,
    group === 'admins' ? eq(users.role, 'admin') : undefined,
    group === 'blocked' ? isNotNull(users.blockedAt) : undefined,
    group === 'unpaid' ? and(eq(users.role, 'user'), notExists(paidBookings())) : undefined,
    // They came before, but their last show was more than 90 days ago. A ticket for a coming show counts as coming back.
    group === 'lapsed' ? and(eq(users.role, 'user'), exists(paidBookings()), notExists(paidBookings(gte(bookings.startsAt, sql`now() - interval '90 days'`)))) : undefined,
    // The same people as the overview counts.
    group === 'new' ? and(eq(users.role, 'user'), gte(users.createdAt, sql`now() - interval '7 days'`)) : undefined,
    // Once can happen to anyone.
    group === 'missed' ? and(eq(users.role, 'user'), sql`(${countMissed(db, users.id)}) > 1`) : undefined,
  );
  const items = db
    .select({ ...view, spent })
    .from(users)
    .leftJoin(paid, eq(paid.userId, users.id))
    .where(where)
    .orderBy(...(orders[sort] ?? [desc(users.role)]), desc(users.createdAt), users.id)
    .$dynamic();
  return { items, count: db.select({ total: count() }).from(users).where(where) };
}

export const exportUsers = async (db, filters) => usersCsv(await found(db, filters).items.limit(MAX_ROWS + 1));

export async function listUsers(db, { page, limit, ...filters }) {
  const matching = found(db, filters);
  const [items, [{ total }]] = await Promise.all([matching.items.limit(limit).offset((page - 1) * limit), matching.count]);
  return { items, page, pages: Math.ceil(total / limit), total };
}

const LATEST_BOOKINGS = 10;
const LATEST_REVIEWS = 10;

// One person with what they have paid in total, and their latest bookings, reviews and messages. Refunded bookings are not confirmed, so they do not count.
export async function getUser(db, id) {
  const own = eq(bookings.userId, id);
  const byUser = eq(reviews.userId, id);
  const [[user], [paid], total, latest, written, rated, reviewCount, [cancelled], [missed]] = await Promise.all([
    db.select({ ...view, staffNote: users.staffNote }).from(users).where(eq(users.id, id)),
    db
      .select({
        count: count(),
        amount: sum(bookings.total).mapWith(Number),
        lastShowAt: sql`max(${bookings.startsAt}) filter (where ${bookings.startsAt} <= now())`.mapWith(bookings.startsAt),
        nextShowAt: sql`min(${bookings.startsAt}) filter (where ${bookings.startsAt} > now())`.mapWith(bookings.startsAt),
      })
      .from(bookings)
      .where(and(own, eq(bookings.status, 'confirmed'))),
    db.$count(bookings, own),
    db.query.bookings.findMany({ where: own, ...bookingView, orderBy: [desc(bookings.createdAt), bookings.id], limit: LATEST_BOOKINGS }),
    listOwnMessages(db, { id }, 1),
    db
      .select({ id: reviews.id, rating: reviews.rating, text: reviews.text, createdAt: reviews.createdAt, movie: { id: movies.id, title: movies.title } })
      .from(reviews)
      .innerJoin(movies, eq(movies.id, reviews.movieId))
      .where(byUser)
      .orderBy(desc(reviews.createdAt), reviews.id)
      .limit(LATEST_REVIEWS),
    db.$count(reviews, byUser),
    // Paid ones only, and not when the cinema cancelled the showtime.
    db
      .select({ count: count() })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .where(and(own, eq(bookings.status, 'cancelled'), isNotNull(bookings.confirmedAt), isNull(shows.cancelledAt))),
    countMissed(db, id),
  ]);
  if (!user) throw userNotFound();
  return { ...user, spent: paid.amount ?? 0, lastShowAt: paid.lastShowAt, nextShowAt: paid.nextShowAt, paidBookings: paid.count, cancelledBookings: cancelled.count, missedBookings: missed.count, bookings: { items: latest.map(present), total }, reviews: { items: rated, total: reviewCount }, messages: { items: written.items, total: written.total } };
}

export async function setRole(db, id, role) {
  return db.transaction(async (tx) => {
    // Locking every administrator, in one order, stops two of them removing each other at the same moment.
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).orderBy(users.id).for('update');
    if (role === 'user' && admins.length === 1 && admins[0].id === id) {
      throw new HttpError(409, 'LAST_ADMIN', 'This is the only administrator. Make someone else an administrator first.');
    }
    // An administrator is never blocked.
    const [user] = await tx.update(users).set(role === 'admin' ? { role, blockedAt: null } : { role }).where(eq(users.id, id)).returning(view);
    if (!user) throw userNotFound();
    return user;
  });
}

export async function setNote(db, id, staffNote) {
  const [user] = await db.update(users).set({ staffNote }).where(eq(users.id, id)).returning({ id: users.id, staffNote: users.staffNote });
  if (!user) throw userNotFound();
  return user;
}

export async function setBlocked(db, id, blocked) {
  // The role is checked by the change itself, so nobody can be promoted in between.
  const [user] = await db
    .update(users)
    .set({ blockedAt: blocked ? new Date() : null })
    .where(and(eq(users.id, id), eq(users.role, 'user')))
    .returning(view);
  if (user) return user;
  if (await db.$count(users, eq(users.id, id))) throw new HttpError(409, 'IS_ADMIN', 'Administrators cannot be blocked. Take away their admin access first.');
  throw userNotFound();
}
