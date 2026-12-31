import { and, avg, count, countDistinct, desc, eq, gte, ilike, isNull, lt, lte, max, sql, sum } from 'drizzle-orm';
import { bookings, cinemas, movies, reviews, screens, shows } from '../db/schema.js';
import { indianDate, indianYearRange } from '../time.js';
import { hasUpcomingShow } from './movies.js';
import { helpful } from './reviews.js';
import { containsPattern } from './search.js';

const PER_PAGE = 20;

// Films with a paid show that has begun, the latest first. Two bookings for the same show are one visit.
// 'unrated' has only those the customer can still rate, so no film that has left the site.
export async function listSeenFilms(db, user, { page, show, sort, year, q }) {
  const ownReview = and(eq(reviews.movieId, movies.id), eq(reviews.userId, user.id));
  const wanted = year && indianYearRange(year);
  const inYear = wanted ? and(gte(shows.startsAt, wanted.start), lt(shows.startsAt, wanted.end)) : undefined;
  const seen = and(inYear, eq(bookings.userId, user.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date()), show === 'unrated' ? and(isNull(reviews.id), eq(movies.isActive, true)) : undefined, q ? ilike(movies.title, containsPattern(q)) : undefined);
  const visits = db
    .selectDistinct({ showId: shows.id, movieId: shows.movieId, runtime: movies.runtime })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .leftJoin(reviews, ownReview)
    .where(seen)
    .as('visits');
  const lastSeen = max(shows.startsAt);
  const lastCinema = sql`(array_agg(${cinemas.name} || ', ' || ${cinemas.city} order by ${shows.startsAt} desc))[1]`;
  const orders = { rating: [sql`${reviews.rating} desc nulls last`], visits: [desc(countDistinct(shows.id))] };
  const [items, [{ total, minutes }], [{ spent, saved }]] = await Promise.all([
    db
      .select({ id: movies.id, title: movies.title, posterUrl: movies.posterUrl, isActive: movies.isActive, canBook: and(eq(movies.isActive, true), hasUpcomingShow(db)), visits: countDistinct(shows.id), lastSeen, lastCinema, myRating: reviews.rating, myReview: reviews.text, reply: reviews.reply, helpful })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .innerJoin(screens, eq(screens.id, shows.screenId))
      .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
      .leftJoin(reviews, ownReview)
      .where(seen)
      .groupBy(movies.id, reviews.id)
      .orderBy(...(orders[sort] ?? []), desc(lastSeen), movies.id)
      .limit(PER_PAGE)
      .offset((page - 1) * PER_PAGE),
    db.select({ total: countDistinct(visits.movieId), minutes: sum(visits.runtime).mapWith(Number) }).from(visits),
    // Tickets and snacks after promo codes, with every booking for the same show.
    db
      .select({ spent: sum(bookings.total).mapWith(Number), saved: sum(bookings.discount).mapWith(Number) })
      .from(bookings)
      .innerJoin(shows, eq(shows.id, bookings.showId))
      .innerJoin(movies, eq(movies.id, shows.movieId))
      .leftJoin(reviews, ownReview)
      .where(seen),
  ]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total, minutes: minutes ?? 0, spent: spent ?? 0, saved: saved ?? 0 };
}

function countEach(values) {
  const times = new Map();
  for (const value of values) times.set(value, (times.get(value) ?? 0) + 1);
  return times;
}

const MAX_GENRES = 5;

// The value that appears most, the first of them when there are several. Once is not a habit, so then there is none.
function mostOf(values) {
  const times = countEach(values);
  const most = Math.max(0, ...times.values());
  return most > 1 ? [...times.keys()].find((value) => times.get(value) === most) : null;
}

// The stars someone gives on average, the genre of most films they have seen, and the cinema they went to most. The latest visit decides between equals. Also the genres with the number of films, the most first, and every year with a visit, the latest first.
export async function findHabits(db, user) {
  const [{ ratings, average }] = await db
    .select({ ratings: count(), average: avg(reviews.rating).mapWith(Number) })
    .from(reviews)
    .where(eq(reviews.userId, user.id));
  // Two bookings for the same show are one visit.
  const visits = await db
    .selectDistinct({ showId: shows.id, startsAt: shows.startsAt, movieId: movies.id, genres: movies.genres, cinema: cinemas.name, city: cinemas.city })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .innerJoin(movies, eq(movies.id, shows.movieId))
    .innerJoin(screens, eq(screens.id, shows.screenId))
    .innerJoin(cinemas, eq(cinemas.id, screens.cinemaId))
    .where(and(eq(bookings.userId, user.id), eq(bookings.status, 'confirmed'), lte(shows.startsAt, new Date())))
    .orderBy(desc(shows.startsAt), shows.id);
  const films = new Map(visits.map(({ movieId, genres }) => [movieId, genres]));
  const seenGenres = [...films.values()].flat();
  const genres = [...countEach(seenGenres)]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_GENRES)
    .map(([name, count]) => ({ name, films: count }));
  // One rating is its own average.
  return { averageRating: ratings > 1 ? average : null, genre: mostOf(seenGenres), genres, cinema: mostOf(visits.map(({ cinema, city }) => `${cinema}, ${city}`)), years: [...new Set(visits.map(({ startsAt }) => indianDate(startsAt).slice(0, 4)))] };
}
