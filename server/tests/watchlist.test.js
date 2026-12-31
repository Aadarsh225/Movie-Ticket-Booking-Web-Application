import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { movies } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());
beforeEach(reset);

const call = (method, path = '', customer = 'asha') => request(app)[method](`/api/watchlist${path}`).set(as(customer));
const titles = async (customer) => (await call('get', '', customer).expect(200)).body.items.map((movie) => movie.title);

test('films are saved once, newest first, and only for the customer who saved them', async () => {
  const first = await make.movie({ title: 'First' });
  const second = await make.movie({ title: 'Second' });
  await call('put', `/${first.id}`).expect(200);
  await Promise.all([1, 2, 3].map(() => call('put', `/${second.id}`).expect(200)));
  expect(await titles()).toEqual(['Second', 'First']);
  expect((await call('get', `/${first.id}`)).body).toEqual({ saved: true });
  expect((await call('get', `/${first.id}`, 'ravi')).body).toEqual({ saved: false });
  // Ravi cannot remove what Asha saved.
  await call('delete', `/${first.id}`, 'ravi').expect(200);
  expect(await titles('ravi')).toEqual([]);
  await call('delete', `/${second.id}`).expect(200);
  expect(await titles()).toEqual(['First']);
});

test('hidden films disappear until they are shown again, and cannot be added', async () => {
  const movie = await make.movie({ title: 'Now and then' });
  await call('put', `/${movie.id}`).expect(200);
  const show = (isActive) => db.update(movies).set({ isActive }).where(eq(movies.id, movie.id));
  await show(false);
  expect((await call('get').expect(200)).body).toMatchObject({ items: [], total: 0 });
  await call('put', `/${movie.id}`, 'ravi').expect(404);
  await show(true);
  expect(await titles()).toEqual(['Now and then']);
  await call('put', `/${randomUUID()}`).expect(404);
  await request(app).get('/api/watchlist').expect(401);
});

test('the list can be narrowed to films that can be booked now', async () => {
  const screen = await make.screen(await make.cinema());
  const add = async (title, hours, values) => {
    const movie = await make.movie({ title });
    if (hours) await make.show(movie, screen, inHours(hours), values);
    await call('put', `/${movie.id}`).expect(200);
  };
  await add('Open', 5);
  await add('Begun', -1);
  await add('Withdrawn', 10, { cancelledAt: new Date() });
  await add('Without showtimes');
  const { body } = await call('get', '?bookable=true').expect(200);
  expect(body).toMatchObject({ total: 1, items: [{ title: 'Open' }] });
  expect(await titles()).toHaveLength(4);
  await call('get', '?bookable=yes').expect(400);
});

test('the list can be sorted by rating or title, also with only films that can be booked', async () => {
  const screen = await make.screen(await make.cinema());
  for (const [title, rating, hours] of [['Moons', 9, 5], ['Alibi', null, 10], ['Reel', 7]]) {
    const movie = await make.movie({ title, rating });
    if (hours) await make.show(movie, screen, inHours(hours));
    await call('put', `/${movie.id}`).expect(200);
  }
  const sorted = async (query) => (await call('get', query).expect(200)).body.items.map((movie) => movie.title);
  expect(await sorted('')).toEqual(['Reel', 'Alibi', 'Moons']);
  expect(await sorted('?sort=rating')).toEqual(['Moons', 'Reel', 'Alibi']);
  expect(await sorted('?sort=title&bookable=true')).toEqual(['Alibi', 'Moons']);
  await call('get', '?sort=popular').expect(400);
});

test('each film says when its next show starts that can still be booked', async () => {
  const screen = await make.screen(await make.cinema());
  const closed = await make.screen(await make.cinema({ isActive: false }));
  const train = await make.movie({ title: 'Train' });
  const other = await make.movie({ title: 'Other' });
  await make.show(train, screen, inHours(-1));
  await make.show(train, screen, inHours(4), { cancelledAt: new Date() });
  await make.show(train, closed, inHours(5));
  await make.show(train, screen, inHours(20));
  const next = await make.show(train, screen, inHours(10));
  await make.show(other, closed, inHours(15));
  for (const { id } of [train, other]) await call('put', `/${id}`).expect(200);
  const { body } = await call('get').expect(200);
  expect(body.items.map((movie) => [movie.title, movie.nextShowAt, movie.nextShowId])).toEqual([['Other', null, null], ['Train', next.startsAt.toISOString(), next.id]]);
});

test('the list can be searched by title, only among the own films', async () => {
  const screen = await make.screen(await make.cinema());
  for (const [title, hours, customer] of [['Night Train', 5], ['Late Night', null], ['100% Night', null, 'ravi'], ['Paper Moons', 10]]) {
    const movie = await make.movie({ title });
    if (hours) await make.show(movie, screen, inHours(hours));
    await call('put', `/${movie.id}`, customer).expect(200);
  }
  const found = async (query) => {
    const { body } = await call('get', query).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map((movie) => movie.title);
  };
  expect(await found('?q=%20NIGHT')).toEqual(['Late Night', 'Night Train']);
  expect(await found('?q=night&bookable=true')).toEqual(['Night Train']);
  expect(await found('?q=%25')).toEqual([]);
  await call('get', `?q=${'x'.repeat(101)}`).expect(400);
});

test('the page of a film says how many people saved it', async () => {
  const [wanted, other] = [await make.movie(), await make.movie()];
  const saved = async ({ id }) => (await request(app).get(`/api/movies/${id}`).expect(200)).body.savedBy;
  expect(await saved(wanted)).toBe(0);
  for (const clerkId of ['asha', 'ravi']) {
    await make.user({ clerkId });
    await request(app).put(`/api/watchlist/${wanted.id}`).set(as(clerkId)).expect(200);
  }
  expect([await saved(wanted), await saved(other)]).toEqual([2, 0]);
});

test('saved films say whether this customer has seen them', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const screen = await make.screen(await make.cinema());
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  const book = async (title, user, startsAt, values) => {
    const film = await make.movie({ title });
    await make.booking(user, await make.show(film, screen, startsAt), values);
    await call('put', `/${film.id}`).expect(200);
  };
  await book('Seen', asha, inHours(-10), paid);
  await book('Seen by Ravi', ravi, inHours(-20), paid);
  await book('Cancelled', asha, inHours(-30), { status: 'cancelled' });
  await book('Tomorrow', asha, inHours(20), paid);
  const { body } = await call('get').expect(200);
  expect(body.items.map((film) => [film.title, film.seen])).toEqual([['Tomorrow', false], ['Cancelled', false], ['Seen by Ravi', false], ['Seen', true]]);
});

test('the list can begin with the film that can be booked next, and those without a show come last', async () => {
  const screen = await make.screen(await make.cinema());
  const add = async (title, ...shows) => {
    const film = await make.movie({ title });
    for (const [hours, values] of shows) await make.show(film, screen, inHours(hours), values);
    await call('put', `/${film.id}`).expect(200);
  };
  await add('Later', [30]);
  await add('Nothing planned');
  await add('Next', [50], [10]);
  await add('Cancelled', [5, { cancelledAt: new Date() }], [40]);
  await add('Over', [-5]);
  expect((await call('get', '?sort=next').expect(200)).body.items.map((film) => film.title)).toEqual(['Next', 'Later', 'Cancelled', 'Over', 'Nothing planned']);
});

test('films the customer has seen can be left out of the list', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const screen = await make.screen(await make.cinema());
  for (const [title, user, hours] of [['Seen', asha, -10], ['Seen by Ravi', ravi, -20], ['Tomorrow', asha, 20]]) {
    const film = await make.movie({ title });
    await make.booking(user, await make.show(film, screen, inHours(hours)), { status: 'confirmed', confirmedAt: new Date() });
    await call('put', `/${film.id}`).expect(200);
  }
  const { body } = await call('get', '?unseen=true&sort=title').expect(200);
  expect([body.total, ...body.items.map((film) => film.title)]).toEqual([2, 'Seen by Ravi', 'Tomorrow']);
  expect((await call('get', '?unseen=true&bookable=true').expect(200)).body.items.map((film) => film.title)).toEqual(['Tomorrow']);
  await call('get', '?unseen=no').expect(400);
});

test('the list is narrowed to a genre, and only genres of visible saved films are offered', async () => {
  const save = async (title, genres, who, values) => call('put', `/${(await make.movie({ title, genres, ...values })).id}`, who).expect(200);
  await save('Both', ['Thriller', 'Drama']);
  await save('Funny', ['Comedy']);
  await save('Of Ravi', ['Horror'], 'ravi');
  const hidden = await make.movie({ genres: ['War'] });
  await call('put', `/${hidden.id}`).expect(200);
  await db.update(movies).set({ isActive: false }).where(eq(movies.id, hidden.id));
  expect((await call('get', '/genres').expect(200)).body).toEqual({ items: ['Comedy', 'Drama', 'Thriller'] });
  expect((await call('get', '?genre=Drama').expect(200)).body).toMatchObject({ total: 1, items: [{ title: 'Both' }] });
  expect((await call('get', '?genre=Horror').expect(200)).body.total).toBe(0);
});

test('the list can begin with the shortest film, and equal ones go by title', async () => {
  for (const [title, runtime] of [['Long', 180], ['Zebra', 90], ['Apple', 90], ['Middle', 120]]) await call('put', `/${(await make.movie({ title, runtime })).id}`).expect(200);
  expect((await call('get', '?sort=shortest').expect(200)).body.items.map((film) => film.title)).toEqual(['Apple', 'Zebra', 'Middle', 'Long']);
});
test('a customer removes all saved films they have seen, and nothing else', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha' }), await make.user({ clerkId: 'ravi' })];
  const screen = await make.screen(await make.cinema());
  const paid = { status: 'confirmed', confirmedAt: new Date() };
  const save = async (title, visitor, hours, values, film) => {
    const movie = await make.movie({ title });
    await make.booking(visitor, await make.show(movie, screen, inHours(hours)), { ...paid, ...values });
    for (const customer of ['asha', 'ravi']) await call('put', `/${movie.id}`, customer).expect(200);
    if (film) await db.update(movies).set(film).where(eq(movies.id, movie.id));
    return movie;
  };
  await save('Seen', asha, -10);
  await save('Seen by Ravi', ravi, -20);
  await save('Coming', asha, 5);
  await save('Cancelled', asha, -30, { status: 'cancelled' });
  const hidden = await save('Hidden', asha, -40, {}, { isActive: false });
  expect((await call('delete', '/seen').expect(200)).body).toEqual({ removed: 1 });
  expect((await titles()).sort()).toEqual(['Cancelled', 'Coming', 'Seen by Ravi']);
  expect(await titles('ravi')).toHaveLength(4);
  expect((await call('get', `/${hidden.id}`)).body).toEqual({ saved: true });
  expect((await call('delete', '/seen').expect(200)).body).toEqual({ removed: 0 });
  await request(app).delete('/api/watchlist/seen').expect(401);
});
