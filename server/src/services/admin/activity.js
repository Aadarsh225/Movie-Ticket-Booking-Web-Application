import { and, count, desc, eq, gte, ilike, lt, or } from 'drizzle-orm';
import { activity, bookings, cinemas, messages, movies, promoCodes, questions, reviews, screens, shows, snacks, users } from '../../db/schema.js';
import { indianDayRange } from '../../time.js';
import { containsPattern } from '../search.js';
import { activityCsv, MAX_ROWS } from './export.js';

const PER_PAGE = 20;
const showTime = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const nameIn = (table, column) => (db, id) => db.select({ name: column }).from(table).where(eq(table.id, id));

// How to name the thing that each part of the admin API is about.
const names = {
  movies: nameIn(movies, movies.title),
  tmdb: nameIn(movies, movies.title),
  cinemas: nameIn(cinemas, cinemas.name),
  bookings: nameIn(bookings, bookings.reference),
  snacks: nameIn(snacks, snacks.name),
  promos: nameIn(promoCodes, promoCodes.code),
  users: nameIn(users, users.name),
  questions: nameIn(questions, questions.question),
  screens: async (db, id) => {
    const rows = await db.select({ cinema: cinemas.name, screen: screens.name }).from(screens).innerJoin(cinemas, eq(cinemas.id, screens.cinemaId)).where(eq(screens.id, id));
    return rows.map(({ cinema, screen }) => ({ name: `${cinema}, ${screen}` }));
  },
  shows: async (db, id) => {
    const rows = await db.select({ title: movies.title, startsAt: shows.startsAt }).from(shows).innerJoin(movies, eq(movies.id, shows.movieId)).where(eq(shows.id, id));
    return rows.map(({ title, startsAt }) => ({ name: `${title}, ${showTime.format(startsAt)}` }));
  },
  messages: (db, id) => db.select({ name: users.name }).from(messages).innerJoin(users, eq(users.id, messages.userId)).where(eq(messages.id, id)),
  reviews: (db, id) => db.select({ name: movies.title }).from(reviews).innerJoin(movies, eq(movies.id, reviews.movieId)).where(eq(reviews.id, id)),
};

export async function nameOf(db, area, id) {
  const [found] = (await names[area]?.(db, id)) ?? [];
  return found?.name ?? null;
}

export const addActivity = (db, entry) => db.insert(activity).values(entry);

// The changes that match a search and an Indian day, the latest first.
function found(db, { q, date }) {
  const day = date && indianDayRange(date);
  const matches = q ? or(...[activity.action, activity.subject, users.name, users.email].map((column) => ilike(column, containsPattern(q)))) : undefined;
  const where = and(matches, day && gte(activity.createdAt, day.start), day && lt(activity.createdAt, day.end));
  const items = db
    .select({ id: activity.id, action: activity.action, subject: activity.subject, createdAt: activity.createdAt, user: { name: users.name, email: users.email } })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.userId))
    .where(where)
    .orderBy(desc(activity.createdAt), activity.id)
    .$dynamic();
  return { items, count: db.select({ total: count() }).from(activity).innerJoin(users, eq(users.id, activity.userId)).where(where) };
}

export const exportActivity = async (db, filters) => activityCsv(await found(db, filters).items.limit(MAX_ROWS + 1));

export async function listActivity(db, { page, ...filters }) {
  const matching = found(db, filters);
  const [items, [{ total }]] = await Promise.all([matching.items.limit(PER_PAGE).offset((page - 1) * PER_PAGE), matching.count]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total };
}
