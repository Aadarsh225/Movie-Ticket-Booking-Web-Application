import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { reviews, watchlist } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
});
afterAll(() => pool.end());

const input = { title: 'Night Train', runtime: 120, language: 'hi', releaseDate: '2026-12-01' };

test('a movie can be added, changed and seen by customers', async () => {
  const { body: movie } = await send('post', '/movies', { ...input, genres: ['Drama'], trailerUrl: 'https://video.example/1' }).expect(201);
  const { body: changed } = await send('patch', `/movies/${movie.id}`, { isFeatured: true, title: ' Day Train ' }).expect(200);
  expect(changed).toMatchObject({ title: 'Day Train', isFeatured: true, genres: ['Drama'], runtime: 120, trailerUrl: 'https://video.example/1' });
  const { body } = await request(app).get('/api/movies?section=featured').expect(200);
  expect(body.items.map((item) => item.title)).toEqual(['Day Train']);
});

test.each([
  ['a missing title', { title: undefined }],
  ['no running time', { runtime: 0 }],
  ['an impossible date', { releaseDate: '2026-02-30' }],
  ['a script address', { trailerUrl: 'javascript:alert(1)' }],
  ['a script in the cast', { cast: [{ name: 'A', character: null, imageUrl: 'data:text/html,x' }] }],
  ['an unknown field', { id: 'x' }],
])('%s is refused', async (name, change) => {
  await send('post', '/movies', { ...input, ...change }).expect(400);
});

test('an empty change and an unknown movie are refused', async () => {
  const movie = await make.movie();
  await send('patch', `/movies/${movie.id}`, {}).expect(400);
  const missing = '/movies/00000000-0000-4000-8000-000000000000';
  await send('patch', missing, { title: 'X' }).expect(404);
  await send('delete', missing).expect(404);
});

test('an unused movie is deleted; one with showtimes is archived and hidden', async () => {
  const unused = await make.movie();
  const used = await make.movie({ isFeatured: true });
  await make.show(used, await make.screen(await make.cinema()));
  expect((await send('delete', `/movies/${unused.id}`).expect(200)).body.result).toBe('deleted');
  expect((await send('delete', `/movies/${used.id}`).expect(200)).body.result).toBe('archived');
  expect((await send('get', '/movies').expect(200)).body.items).toMatchObject([{ id: used.id, isActive: false, isFeatured: false }]);
  expect((await request(app).get('/api/movies')).body.total).toBe(0);
});

test('customers cannot use any of these addresses', async () => {
  const movie = await make.movie();
  for (const [method, path] of [['get', ''], ['post', ''], ['get', `/${movie.id}`], ['patch', `/${movie.id}`], ['delete', `/${movie.id}`]]) {
    await request(app)[method](`/api/admin/movies${path}`).set(as('customer')).send(input).expect(403);
    await request(app)[method](`/api/admin/movies${path}`).send(input).expect(401);
  }
  expect((await request(app).get('/api/movies')).body.total).toBe(1);
});

test('an age rating is one of the official marks, and customers see it', async () => {
  const { body: movie } = await send('post', '/movies', { ...input, certificate: 'UA 16+' }).expect(201);
  await send('patch', `/movies/${movie.id}`, { certificate: '18+' }).expect(400);
  expect((await request(app).get('/api/movies')).body.items[0].certificate).toBe('UA 16+');
  expect((await request(app).get(`/api/movies/${movie.id}`)).body.certificate).toBe('UA 16+');
  expect((await send('patch', `/movies/${movie.id}`, { certificate: null }).expect(200)).body.certificate).toBeNull();
});

test('staff find films without showtimes, featured ones and hidden ones', async () => {
  const screen = await make.screen(await make.cinema());
  await make.show(await make.movie({ title: 'Playing', isFeatured: true }), screen, inHours(5));
  await make.show(await make.movie({ title: 'Finished' }), screen, inHours(-5));
  await make.show(await make.movie({ title: 'Called off' }), screen, inHours(9), { cancelledAt: new Date() });
  await make.movie({ title: 'Hidden', isActive: false });
  const titles = async (query) => {
    const { body } = await send('get', `/movies?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map((movie) => movie.title).sort();
  };
  expect(await titles('state=unplanned')).toEqual(['Called off', 'Finished']);
  expect(await titles('state=unplanned&q=fin')).toEqual(['Finished']);
  expect(await titles('state=featured')).toEqual(['Playing']);
  expect(await titles('state=hidden')).toEqual(['Hidden']);
  await send('get', '/movies?state=lost').expect(400);
});

test('staff see how many people saved each film, and can begin with the most wanted', async () => {
  const wanted = await make.movie({ title: 'Wanted' });
  const some = await make.movie({ title: 'Some' });
  await make.movie({ title: 'Newest' });
  const [asha, ravi] = [await make.user(), await make.user({ name: 'Ravi', email: 'ravi@example.com' })];
  await db.insert(watchlist).values([{ userId: asha.id, movieId: wanted.id }, { userId: ravi.id, movieId: wanted.id }, { userId: ravi.id, movieId: some.id }]);
  const seen = async (query) => {
    const { body } = await send('get', `/movies?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ title, savedBy }) => [title, savedBy]);
  };
  expect(await seen('sort=wanted&state=unplanned')).toEqual([['Wanted', 2], ['Some', 1], ['Newest', 0]]);
  expect((await seen(''))[0]).toEqual(['Newest', 0]);
  expect(await seen('sort=wanted&q=som')).toEqual([['Some', 1]]);
  await send('get', '/movies?sort=oldest').expect(400);
});

test('staff find films without a poster, age rating or description', async () => {
  const complete = { posterUrl: 'https://img.example/p.jpg', certificate: 'U', overview: 'A quiet journey.' };
  await make.movie({ title: 'Complete', ...complete });
  await make.movie({ title: 'No poster', ...complete, posterUrl: null });
  await make.movie({ title: 'No age rating', ...complete, certificate: null });
  await make.movie({ title: 'No description', ...complete, overview: '' });
  const { body } = await send('get', '/movies?state=incomplete').expect(200);
  expect(body.total).toBe(3);
  expect(body.items.map((movie) => movie.title).sort()).toEqual(['No age rating', 'No description', 'No poster']);
});

test('staff see what customers think of each film, and can begin with the best or worst', async () => {
  const [good, bad] = [await make.movie({ title: 'Good', rating: 2 }), await make.movie({ title: 'Bad', rating: 9 })];
  await make.movie({ title: 'Unseen' });
  const [asha, ravi] = [await make.user(), await make.user({ name: 'Ravi', email: 'ravi@example.com' })];
  await db.insert(reviews).values([{ userId: asha.id, movieId: good.id, rating: 5 }, { userId: ravi.id, movieId: good.id, rating: 4 }, { userId: ravi.id, movieId: bad.id, rating: 1 }]);
  await db.insert(watchlist).values([{ userId: asha.id, movieId: good.id }, { userId: ravi.id, movieId: good.id }]);
  const seen = async (query) => {
    const { body } = await send('get', `/movies?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ title, stars, reviewCount, savedBy }) => [title, stars, reviewCount, savedBy]);
  };
  expect(await seen('sort=best')).toEqual([['Good', 4.5, 2, 2], ['Bad', 1, 1, 0], ['Unseen', null, 0, 0]]);
  expect(await seen('sort=worst')).toEqual([['Bad', 1, 1, 0], ['Good', 4.5, 2, 2], ['Unseen', null, 0, 0]]);
  expect(await seen('sort=worst&q=good')).toEqual([['Good', 4.5, 2, 2]]);
});

test('staff see how many showtimes of each film can still be booked', async () => {
  const [often, never] = [await make.movie({ title: 'Often' }), await make.movie({ title: 'Never' })];
  const screen = await make.screen(await make.cinema());
  const closed = await make.screen(await make.cinema({ name: 'Closed', isActive: false }));
  await make.show(often, screen, inHours(3));
  await make.show(often, screen, inHours(30));
  await make.show(often, screen, inHours(50), { cancelledAt: new Date() });
  await make.show(never, screen, inHours(-5));
  await make.show(never, closed, inHours(5));
  const { body } = await send('get', '/movies').expect(200);
  expect(Object.fromEntries(body.items.map((item) => [item.title, item.upcomingShows]))).toEqual({ Often: 2, Never: 0 });

  await make.movie({ title: 'Hidden', isActive: false });
  const sorted = await send('get', '/movies?sort=fewest').expect(200);
  expect(sorted.body.items.map((item) => item.title)).toEqual(['Never', 'Often', 'Hidden']);
});

test('the films are downloaded with the filters and order of the list', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const train = await make.movie({ title: '=Night, Train', runtime: 125, language: 'hi', genres: ['Drama', 'Crime'], certificate: 'UA 13+', rating: 7.8, isFeatured: true });
  await make.movie({ title: 'Paper Moons', isActive: false });
  await make.show(train, await make.screen(await make.cinema()));
  await db.insert(watchlist).values([asha, ravi].map((user) => ({ userId: user.id, movieId: train.id })));
  await db.insert(reviews).values([[asha, 4], [ravi, 5]].map(([user, rating]) => ({ movieId: train.id, userId: user.id, rating })));
  const download = async (query = '') => (await send('get', `/movies/export${query}`).expect(200)).text.trimEnd().split('\r\n');
  const header = 'Title,Release date,Language,Genres,Minutes,Age rating,State,Coming showtimes,On watchlists,Customer reviews,Customer rating of 5,Rating of 10';
  const rows = [`"'=Night, Train",2026-01-01,Hindi,"Drama, Crime",125,UA 13+,Featured,1,2,2,4.5,7.8`, 'Paper Moons,2026-01-01,English,,120,,Hidden,0,0,0,,'];
  expect(await download('?sort=wanted')).toEqual([header, ...rows]);
  expect(await download()).toEqual([header, rows[1], rows[0]]);
  expect(await download('?state=hidden')).toEqual([header, rows[1]]);
  expect(await download('?q=reel')).toEqual([header]);
  await send('get', '/movies/export?page=2').expect(400);
  await request(app).get('/api/admin/movies/export').set(as('asha')).expect(403);
});
test('films are listed from A to Z, also in the spreadsheet', async () => {
  for (const title of ['Salt Road', 'Night Train', 'Paper Moons']) await make.movie({ title });
  const sorted = ['Night Train', 'Paper Moons', 'Salt Road'];
  expect((await send('get', '/movies?sort=title').expect(200)).body.items.map(({ title }) => title)).toEqual(sorted);
  const rows = (await send('get', '/movies/export?sort=title').expect(200)).text.trimEnd().split('\r\n').slice(1);
  expect(rows.map((row) => row.split(',')[0])).toEqual(sorted);
});
