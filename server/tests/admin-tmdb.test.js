import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { movies } from '../src/db/schema.js';
import { createTmdb } from '../src/tmdb.js';
import { factories } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
afterAll(() => pool.end());
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
});

// Shortened copies of real answers.
const found = { id: 360814, title: 'Dangal', release_date: '2016-12-21', poster_path: '/p.jpg' };
const film = {
  ...found,
  overview: 'A father trains his daughters.',
  genres: [{ id: 18, name: 'Drama' }],
  runtime: 161,
  original_language: 'hi',
  vote_average: 7.871,
  vote_count: 1284,
  popularity: 8.2,
  backdrop_path: null,
  credits: { cast: [{ name: 'Aamir Khan', character: 'Mahavir', profile_path: '/a.jpg' }, { name: 'Extra', character: '', profile_path: null }] },
  release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ type: 3, release_date: '2016-12-20T00:00:00.000Z' }] }] },
  videos: { results: [{ site: 'YouTube', type: 'Teaser', key: 'tease' }, { site: 'YouTube', type: 'Trailer', key: 'fan' }, { site: 'YouTube', type: 'Trailer', key: 'real', official: true }] },
};
const setUp = (answer, status = 200) => {
  const send = vi.fn(async (url) => new Response(JSON.stringify(answer ?? (url.includes('/search/') ? { results: [found, { id: 2, title: 'Unknown', release_date: '', poster_path: null }] } : film)), { status }));
  return { send, admin: adminClient(testApp({ db, tmdb: createTmdb('token', send) })) };
};

test('a film is found, imported with its details and never added twice', async () => {
  const { admin, send } = setUp();
  expect((await admin('get', '/tmdb?q=dangal%26page%3D9').expect(200)).body.items).toEqual([
    { tmdbId: 360814, title: 'Dangal', releaseDate: '2016-12-21', posterUrl: 'https://image.tmdb.org/t/p/w185/p.jpg', movieId: null },
    { tmdbId: 2, title: 'Unknown', releaseDate: null, posterUrl: null, movieId: null },
  ]);
  expect(send.mock.calls[0][0]).toBe('https://api.themoviedb.org/3/search/movie?query=dangal%26page%3D9&include_adult=false');
  const { body } = await admin('post', '/tmdb', { tmdbId: 360814 }).expect(201);
  expect(body).toMatchObject({
    tmdbId: 360814, title: 'Dangal', genres: ['Drama'], runtime: 161, language: 'hi', releaseDate: '2016-12-21', rating: 7.871, isActive: true, isFeatured: false,
    posterUrl: 'https://image.tmdb.org/t/p/w500/p.jpg', backdropUrl: null, trailerUrl: 'https://www.youtube.com/watch?v=real',
    cast: [{ name: 'Aamir Khan', character: 'Mahavir', imageUrl: 'https://image.tmdb.org/t/p/w185/a.jpg' }, { name: 'Extra', character: null, imageUrl: null }],
  });
  expect((await admin('post', '/tmdb', { tmdbId: 360814 }).expect(409)).body.error.code).toBe('MOVIE_EXISTS');
  expect(await db.select().from(movies)).toHaveLength(1);
  expect((await admin('get', '/tmdb?q=dangal')).body.items[0].movieId).toBe(body.id);
  // The imported values pass our own form rules.
  const { title, cast, posterUrl, trailerUrl } = body;
  await admin('patch', `/movies/${body.id}`, { title, cast, posterUrl, trailerUrl }).expect(200);
});

test('problems at TMDB are explained and add nothing', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const attempt = async ({ admin }, status) => (await admin('post', '/tmdb', { tmdbId: 1 }).expect(status)).body.error.code;
  expect(await attempt(setUp({}, 404), 404)).toBe('TMDB_MOVIE_NOT_FOUND');
  expect(await attempt(setUp({}, 401), 502)).toBe('TMDB_UNAVAILABLE');
  expect(await attempt(setUp({ ...film, runtime: 0 }), 422)).toBe('TMDB_INCOMPLETE');
  const offline = createTmdb('token', () => Promise.reject(new Error('offline')));
  expect(await attempt({ admin: adminClient(testApp({ db, tmdb: offline })) }, 502)).toBe('TMDB_UNAVAILABLE');
  expect(await attempt({ admin: adminClient(testApp({ db, tmdb: createTmdb(undefined) })) }, 503)).toBe('TMDB_NOT_SET');
  expect(await db.select().from(movies)).toEqual([]);
  log.mockRestore();
});

test('the release date is the first day in Indian cinemas, not a premiere or a stream', async () => {
  const dates = [[4, '2017-02-01'], [3, '2016-12-23'], [2, '2016-12-22'], [1, '2016-12-01']].map(([type, day]) => ({ type, release_date: `${day}T00:00:00.000Z` }));
  const { admin } = setUp({ ...film, release_dates: { results: [{ iso_3166_1: 'IN', release_dates: dates }] } });
  expect((await admin('post', '/tmdb', { tmdbId: 1 }).expect(201)).body.releaseDate).toBe('2016-12-22');
});

test('customers cannot search or import', async () => {
  const app = testApp({ db, tmdb: createTmdb('token', setUp().send) });
  await request(app).get('/api/admin/tmdb?q=x').set(as('asha')).expect(403);
  await request(app).post('/api/admin/tmdb').set(as('asha')).send({ tmdbId: 1 }).expect(403);
});

test.each([
  ['UA 13+', ['UA 13+']],
  ['UA 13+', ['', 'U/A 13+']],
  ['A', ['UA 16+', 'A']],
  [null, ['18+', '']],
])('the Indian age rating is read as %s', async (expected, marks) => {
  const day = '2016-12-21T00:00:00.000Z';
  const streamed = { type: 4, release_date: day, certification: 'A' };
  const results = [
    { iso_3166_1: 'US', release_dates: [{ type: 3, release_date: day, certification: 'U' }] },
    { iso_3166_1: 'IN', release_dates: [streamed, ...marks.map((certification) => ({ type: 3, release_date: day, certification }))] },
  ];
  const { admin } = setUp({ ...film, release_dates: { results } });
  expect((await admin('post', '/tmdb', { tmdbId: 1 }).expect(201)).body.certificate).toBe(expected);
});
