import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { cinemas, movies, screens, seats, users } from '../src/db/schema.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
beforeEach(reset);
afterAll(() => pool.end());

const UNIQUE = '23505';
const FOREIGN_KEY = ['23503', '23001'];
const CHECK = '23514';

const movie = { title: 'Night Train', runtime: 110, language: 'en', releaseDate: '2026-12-01' };

async function insert(table, values) {
  const [row] = await db.insert(table).values(values).returning();
  return row;
}

async function errorCode(query) {
  try {
    await query;
  } catch (error) {
    return error.cause?.code;
  }
  return 'no error';
}

async function createScreen() {
  const cinema = await insert(cinemas, { name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road' });
  const screen = await insert(screens, { cinemaId: cinema.id, name: 'Screen 1' });
  return { cinema, screen };
}

test('new users are customers and Clerk accounts are unique', async () => {
  const user = { clerkId: 'user_1', name: 'Asha', email: 'asha@example.com' };
  expect((await insert(users, user)).role).toBe('user');
  expect(await errorCode(insert(users, user))).toBe(UNIQUE);
});

test('movies keep their structured data and reject impossible values', async () => {
  const cast = [{ name: 'A. Actor', character: 'Driver', imageUrl: null }];
  const saved = await insert(movies, { ...movie, tmdbId: 5, genres: ['Drama', 'Thriller'], cast });
  expect(saved).toMatchObject({ cast, genres: ['Drama', 'Thriller'], releaseDate: '2026-12-01', isActive: true });

  expect(await errorCode(insert(movies, { ...movie, tmdbId: 5 }))).toBe(UNIQUE);
  expect(await errorCode(insert(movies, { ...movie, runtime: 0 }))).toBe(CHECK);
  expect(await errorCode(insert(movies, { ...movie, rating: 11 }))).toBe(CHECK);
});

test('several movies can be added by hand without a TMDB id', async () => {
  await insert(movies, movie);
  expect(await errorCode(insert(movies, movie))).toBe('no error');
});

test('updating a row changes its updated time', async () => {
  const saved = await insert(movies, { ...movie, updatedAt: new Date('2020-01-01') });
  const [changed] = await db.update(movies).set({ title: 'Day Train' }).where(eq(movies.id, saved.id)).returning();
  expect(changed.updatedAt.getTime()).toBeGreaterThan(saved.updatedAt.getTime());
});

test('screen names and seat positions are unique, and seats are well formed', async () => {
  const { cinema, screen } = await createScreen();
  expect(await errorCode(insert(screens, { cinemaId: cinema.id, name: 'Screen 1' }))).toBe(UNIQUE);

  const seat = { screenId: screen.id, row: 'A', number: 1 };
  expect((await insert(seats, seat)).category).toBe('standard');
  expect(await errorCode(insert(seats, seat))).toBe(UNIQUE);
  expect(await errorCode(insert(seats, { ...seat, row: 'a1' }))).toBe(CHECK);
  expect(await errorCode(insert(seats, { ...seat, number: 0 }))).toBe(CHECK);
});

test('a cinema with screens cannot be deleted; deleting a screen removes its seats', async () => {
  const { cinema, screen } = await createScreen();
  await insert(seats, { screenId: screen.id, row: 'A', number: 1 });
  expect(FOREIGN_KEY).toContain(await errorCode(db.delete(cinemas).where(eq(cinemas.id, cinema.id))));
  await db.delete(screens).where(eq(screens.id, screen.id));
  expect(await db.select().from(seats)).toHaveLength(0);
});
