import { existsSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { seed } from '../src/scripts/seed.js';
import { factories } from './factories.js';
import { testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const env = { NODE_ENV: 'development', CLIENT_URL: 'http://localhost:5173' };
beforeEach(reset);
afterAll(() => pool.end());

test('an empty database becomes a site with films in every section', async () => {
  expect(await seed(db, env)).toEqual({ movies: 8, cinemas: 2, shows: 84 });
  const app = testApp({ db });
  const titles = async (section) => (await request(app).get(`/api/movies?section=${section}`).expect(200)).body.items.map((movie) => movie.title);
  expect(await titles('featured')).toHaveLength(3);
  expect(await titles('now-showing')).toHaveLength(6);
  expect(await titles('upcoming')).toEqual(['The Lighthouse Tax', 'Last Reel']);
});

test('every demo picture exists', async () => {
  await seed(db, env);
  for (const movie of await db.query.movies.findMany()) {
    for (const url of [movie.posterUrl, movie.backdropUrl]) expect(existsSync(new URL(`../../client/public${new URL(url).pathname}`, import.meta.url)), url).toBe(true);
  }
});

test('production and databases in use are refused without changes', async () => {
  await expect(seed(db, { ...env, NODE_ENV: 'production' })).rejects.toThrow('not for production');
  expect(await db.query.movies.findMany()).toEqual([]);
  await factories(db).cinema();
  await expect(seed(db, env)).rejects.toThrow('already has movies or cinemas');
  expect(await db.query.movies.findMany()).toEqual([]);
});
