import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { reviewReports, reviews } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let movie, past, future;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  movie = await make.movie();
  const screen = await make.screen(await make.cinema());
  past = await make.show(movie, screen, inHours(-3));
  future = await make.show(movie, screen, inHours(5));
});

const confirmed = { status: 'confirmed', confirmedAt: new Date() };
async function viewer(clerkId, name = 'Asha Rao') {
  const user = await make.user({ clerkId, name });
  await make.booking(user, past, confirmed);
  return user;
}
const review = (clerkId, body, id = movie.id) => request(app).put(`/api/movies/${id}/review`).set(as(clerkId)).send(body);
const list = async (query = '') => (await request(app).get(`/api/movies/${movie.id}/reviews${query}`).expect(200)).body;
const mine = async (clerkId) => (await request(app).get(`/api/movies/${movie.id}/review`).set(as(clerkId)).expect(200)).body;

test('someone who has seen the film can review it, change the review and delete it', async () => {
  await viewer('asha');
  expect(await mine('asha')).toEqual({ review: null, canReview: true, lastSeen: expect.any(String), voted: [] });
  await review('asha', { rating: 4, text: ' Lovely <b>film</b> ' }).expect(200);
  await review('asha', { rating: 5, text: 'Even better the second time' }).expect(200);
  const { items, total, average } = await list();
  expect([total, average]).toEqual([1, 5]);
  // No surname, email or account id is published.
  expect(items).toEqual([{ id: expect.any(String), rating: 5, text: 'Even better the second time', spoiler: false, author: 'Asha', createdAt: expect.any(String), helpful: 0, reply: null }]);
  await request(app).delete(`/api/movies/${movie.id}/review`).set(as('asha')).expect(200);
  expect(await list()).toMatchObject({ items: [], total: 0, average: null });
});

test('nobody can review without a paid show that has begun', async () => {
  const early = await make.user({ clerkId: 'early' });
  await make.booking(early, future, confirmed);
  const unpaid = await make.user({ clerkId: 'unpaid' });
  await make.booking(unpaid, past, { status: 'expired' });
  await make.booking(unpaid, past, { status: 'cancelled' });
  for (const person of ['early', 'unpaid', 'stranger']) {
    expect((await review(person, { rating: 1, text: '' }).expect(403)).body.error.code).toBe('NOT_SEEN');
    expect((await mine(person)).canReview).toBe(false);
  }
  await viewer('asha');
  await review('asha', { rating: 5, text: '' }, (await make.movie()).id).expect(403);
  await request(app).put(`/api/movies/${movie.id}/review`).send({ rating: 5, text: '' }).expect(401);
  expect((await list()).total).toBe(0);
});

test('odd ratings and very long texts are refused', async () => {
  await viewer('asha');
  for (const bad of [{ rating: 0, text: '' }, { rating: 6, text: '' }, { rating: 4.5, text: '' }, { rating: 5 }, { rating: 5, text: 'x'.repeat(1001) }, { rating: 5, text: '', userId: 'x' }]) await review('asha', bad).expect(400);
});

test('the average covers every page', async () => {
  for (let index = 0; index < 11; index += 1) {
    await viewer(`person${index}`);
    await review(`person${index}`, { rating: index === 0 ? 5 : 4, text: '' }).expect(200);
  }
  const second = await list('?page=2');
  expect(second).toMatchObject({ page: 2, pages: 2, total: 11 });
  expect(second.items).toHaveLength(1);
  expect(second.average).toBeCloseTo(45 / 11);
});

test('only administrators can remove the review of someone else', async () => {
  await viewer('asha');
  await review('asha', { rating: 1, text: 'Spam' });
  const [{ id }] = (await list()).items;
  await request(app).delete(`/api/admin/reviews/${id}`).set(as('ravi')).expect(403);
  await request(app).delete(`/api/movies/${movie.id}/review`).set(as('ravi')).expect(200);
  expect((await list()).total).toBe(1);
  await send('delete', `/reviews/${id}`).expect(200);
  await send('delete', `/reviews/${id}`).expect(404);
});

test('the reviews are counted by stars, over all pages', async () => {
  expect((await list()).stars).toEqual([0, 0, 0, 0, 0]);
  const ratings = [5, 5, 5, 5, 5, 5, 4, 4, 4, 2, 1];
  for (const [index, rating] of ratings.entries()) {
    await viewer(`viewer${index}`);
    await review(`viewer${index}`, { rating, text: '' }).expect(200);
  }
  for (const page of [1, 2]) expect(await list(`?page=${page}`)).toMatchObject({ stars: [1, 1, 0, 3, 6], total: 11, average: 45 / 11, pages: 2 });
});

test('reviews can be sorted by rating over all pages, the newest first among equals', async () => {
  const ratings = [3, 5, 1, 5, 2, 4, 4, 3, 2, 1, 5];
  for (const [index, rating] of ratings.entries()) {
    await viewer(`viewer${index}`);
    await review(`viewer${index}`, { rating, text: String(index) }).expect(200);
  }
  const all = async (sort) => (await Promise.all([1, 2].map((page) => list(`?sort=${sort}&page=${page}`)))).flatMap(({ items }) => items);
  expect((await all('highest')).map((item) => item.text)).toEqual(['10', '3', '1', '6', '5', '7', '0', '8', '4', '9', '2']);
  expect((await all('lowest')).map((item) => item.rating)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
  expect((await list()).items[0].text).toBe('10');
  await request(app).get(`/api/movies/${movie.id}/reviews?sort=oldest`).expect(400);
});

test('customers report a review once each, and staff keep or remove it', async () => {
  const author = await viewer('asha');
  await viewer('meera', 'Meera Pillai');
  await review('asha', { rating: 1, text: 'Everyone dies' });
  await review('meera', { rating: 2, text: 'Buy my book' });
  const [spam, spoiler] = (await list()).items;
  const report = (clerkId, id, reason) => request(app).post(`/api/reviews/${id}/report`).set(as(clerkId)).send({ reason });
  const reported = async () => (await send('get', '/reviews').expect(200)).body;

  expect(await reported()).toMatchObject({ items: [], total: 0 });
  await report('ravi', spoiler.id, 'other').expect(200);
  await report('ravi', spoiler.id, 'spoiler').expect(200);
  await report('kiran', spoiler.id, 'spoiler').expect(200);
  await report('ravi', spam.id, 'spam').expect(200);
  const { items, total } = await reported();
  expect(total).toBe(2);
  expect(items.map(({ text, reasons }) => [text, reasons])).toEqual([
    ['Everyone dies', ['spoiler', 'spoiler']],
    ['Buy my book', ['spam']],
  ]);
  expect(items[0]).toMatchObject({ movie: { id: movie.id, title: 'Night Train' }, user: { id: author.id, name: 'Asha Rao' } });

  await send('post', `/reviews/${spoiler.id}/keep`).expect(200);
  await send('delete', `/reviews/${spam.id}`).expect(200);
  expect((await reported()).total).toBe(0);
  expect((await list()).items.map((item) => item.text)).toEqual(['Everyone dies']);
});

test('own and unknown reviews cannot be reported, and customers do not see the reports', async () => {
  await viewer('asha');
  await review('asha', { rating: 1, text: 'Spam' });
  const [{ id }] = (await list()).items;
  const report = (path, body) => request(app).post(`/api/reviews/${path}/report`).send(body);
  await report(id, { reason: 'spam' }).expect(401);
  expect((await report(id, { reason: 'spam' }).set(as('asha')).expect(409)).body.error.code).toBe('OWN_REVIEW');
  await report('00000000-0000-4000-8000-000000000000', { reason: 'spam' }).set(as('ravi')).expect(404);
  await report(id, { reason: 'boring' }).set(as('ravi')).expect(400);
  await request(app).get('/api/admin/reviews').set(as('ravi')).expect(403);
  await request(app).post(`/api/admin/reviews/${id}/keep`).set(as('ravi')).expect(403);
  await send('post', '/reviews/00000000-0000-4000-8000-000000000000/keep').expect(404);
});

test('a review is helpful once per customer, and the most helpful can come first', async () => {
  for (const [index, name] of ['asha', 'meera', 'ravi'].entries()) {
    await viewer(name, name);
    await review(name, { rating: 3, text: String(index) }).expect(200);
  }
  const [ravis, meeras, ashas] = (await list()).items;
  const vote = (clerkId, { id }, method = 'put') => request(app)[method](`/api/reviews/${id}/helpful`).set(as(clerkId));

  expect((await vote('kiran', ashas).expect(200)).body).toEqual({ helpful: 1, voted: true });
  // Pressing twice is still one vote.
  await Promise.all([1, 2, 3].map(() => vote('ravi', ashas).expect(200)));
  await vote('kiran', meeras).expect(200);
  expect((await list('?sort=helpful')).items.map(({ text, helpful }) => [text, helpful])).toEqual([
    ['0', 2],
    ['1', 1],
    ['2', 0],
  ]);
  expect(await mine('ravi')).toMatchObject({ review: { id: ravis.id }, voted: [ashas.id] });
  expect(await mine('asha')).toMatchObject({ review: { id: ashas.id }, voted: [] });

  expect((await vote('kiran', ashas, 'delete').expect(200)).body).toEqual({ helpful: 1, voted: false });
  expect((await vote('ravi', ravis).expect(409)).body.error.code).toBe('OWN_REVIEW');
  await vote('ravi', { id: '00000000-0000-4000-8000-000000000000' }).expect(404);
  await request(app).put(`/api/reviews/${ashas.id}/helpful`).expect(401);
  await send('delete', `/reviews/${ashas.id}`).expect(200);
});

test('the cinema replies in public, and a rewritten review loses the reply', async () => {
  await viewer('asha');
  await review('asha', { rating: 2, text: 'Too loud' });
  const [{ id }] = (await list()).items;
  const reply = (text) => send('put', `/reviews/${id}/reply`, { text });
  const shown = async () => (await list()).items[0].reply;

  expect((await reply(' We turned it down. ').expect(200)).body).toEqual({ id, reply: 'We turned it down.' });
  // Another number of stars for the same words changes nothing about them.
  await review('asha', { rating: 3, text: 'Too loud' }).expect(200);
  expect(await shown()).toBe('We turned it down.');
  await review('asha', { rating: 3, text: 'Do you give free tickets?' }).expect(200);
  expect(await shown()).toBeNull();

  await reply('No.').expect(200);
  await reply('').expect(200);
  expect(await shown()).toBeNull();
  const log = (await send('get', '/activity')).body.items.map(({ action, subject }) => [action, subject]);
  expect(log.slice(0, 2)).toEqual([
    ['Removed the reply to a review', 'Night Train'],
    ['Replied to a review', 'Night Train'],
  ]);

  await request(app).put(`/api/admin/reviews/${id}/reply`).set(as('asha')).send({ text: 'Me' }).expect(403);
  await reply('x'.repeat(1001)).expect(400);
  await send('put', '/reviews/00000000-0000-4000-8000-000000000000/reply', { text: 'Hello' }).expect(404);
});

test('a review can say that it gives away the story, until its writer changes that', async () => {
  await viewer('asha');
  await review('asha', { rating: 4, text: 'The train never stops', spoiler: true }).expect(200);
  expect((await list()).items[0].spoiler).toBe(true);
  expect((await mine('asha')).review.spoiler).toBe(true);
  await review('asha', { rating: 4, text: 'Lovely', spoiler: false }).expect(200);
  expect((await list()).items[0].spoiler).toBe(false);
  await review('asha', { rating: 4, text: 'Lovely', spoiler: 'yes' }).expect(400);
});

test('reviews with a chosen number of stars have their own pages, and the totals stay', async () => {
  for (let index = 0; index < 12; index += 1) {
    await viewer(`person${index}`);
    await review(`person${index}`, { rating: index < 11 ? 5 : 2, text: `Text ${index}` }).expect(200);
  }
  expect(await list('?rating=2')).toMatchObject({ pages: 1, total: 12, stars: [0, 1, 0, 0, 11], items: [{ rating: 2, text: 'Text 11' }] });
  const second = await list('?rating=5&page=2');
  expect([second.pages, second.items.length]).toEqual([2, 1]);
  expect(await list('?rating=1')).toMatchObject({ items: [], pages: 0, total: 12 });
  await request(app).get(`/api/movies/${movie.id}/reviews?rating=6`).expect(400);
});

test('staff see all reviews, newest first, and those that still need a reply', async () => {
  await viewer('asha');
  await viewer('ravi', 'Ravi Das');
  await viewer('kiran', 'Kiran');
  await review('asha', { rating: 4, text: 'Lovely' });
  await review('ravi', { rating: 2, text: 'Too loud' });
  await review('kiran', { rating: 5, text: '' });
  const seen = async (show) => {
    const { body } = await send('get', `/reviews?show=${show}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ user, reply, reasons }) => [user.name, reply, reasons]);
  };
  expect(await seen('all')).toEqual([['Kiran', null, []], ['Ravi Das', null, []], ['Asha Rao', null, []]]);
  expect(await seen('reported')).toEqual([]);
  const loud = (await list()).items.find((item) => item.text === 'Too loud');
  await send('put', `/reviews/${loud.id}/reply`, { text: 'We turned it down' }).expect(200);
  // Stars alone need no reply.
  expect(await seen('unanswered')).toEqual([['Asha Rao', null, []]]);
  expect((await seen('all'))[1]).toEqual(['Ravi Das', 'We turned it down', []]);
  await send('get', '/reviews?show=some').expect(400);
});

test('staff search reviews by film, customer and text within the chosen list', async () => {
  const asha = await viewer('asha');
  await viewer('ravi', 'Ravi Das');
  await review('asha', { rating: 4, text: 'Lovely, 100% worth it' });
  await review('ravi', { rating: 2, text: 'Too loud' });
  const other = await make.movie({ title: 'Paper Moons' });
  await make.booking(asha, await make.show(other, await make.screen(await make.cinema({ name: 'Galaxy' })), inHours(-3)), confirmed);
  await review('asha', { rating: 5, text: '' }, other.id);
  const found = async (q, show = 'all') => {
    const { body } = await send('get', `/reviews?${new URLSearchParams({ q, show })}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ movie: { title }, user: { name } }) => `${name}: ${title}`);
  };
  expect(await found('night')).toEqual(['Ravi Das: Night Train', 'Asha Rao: Night Train']);
  expect(await found('asha')).toEqual(['Asha Rao: Paper Moons', 'Asha Rao: Night Train']);
  expect(await found('asha', 'unanswered')).toEqual(['Asha Rao: Night Train']);
  expect(await found('LOUD')).toEqual(['Ravi Das: Night Train']);
  expect(await found('%')).toEqual(['Asha Rao: Night Train']);
  const loud = (await list()).items.find((item) => item.text === 'Too loud');
  // Two reports are still one review.
  for (const clerkId of ['asha', 'kiran']) await request(app).post(`/api/reviews/${loud.id}/report`).set(as(clerkId)).send({ reason: 'spam' }).expect(200);
  expect(await found('ravi', 'reported')).toEqual(['Ravi Das: Night Train']);
  expect(await found('asha', 'reported')).toEqual([]);
});

test('staff narrow any list of reviews to a number of stars', async () => {
  await viewer('asha');
  await viewer('ravi', 'Ravi Das');
  await viewer('kiran', 'Kiran');
  await review('asha', { rating: 1, text: 'Too loud' });
  await review('ravi', { rating: 1, text: '' });
  await review('kiran', { rating: 5, text: 'Lovely' });
  const seen = async (query) => {
    const { body } = await send('get', `/reviews?${query}`).expect(200);
    expect(body.total).toBe(body.items.length);
    return body.items.map(({ user }) => user.name);
  };
  expect(await seen('show=all&rating=1')).toEqual(['Ravi Das', 'Asha Rao']);
  expect(await seen('show=unanswered&rating=1')).toEqual(['Asha Rao']);
  expect(await seen('show=all&rating=1&q=lovely')).toEqual([]);
  expect(await seen('rating=5')).toEqual([]);
  for (const rating of [0, 6, 1.5, 'x']) await send('get', `/reviews?rating=${rating}`).expect(400);
});

test('staff sort reviews by the fewest stars or the oldest, within any list', async () => {
  for (const [id, rating] of [['asha', 3], ['ravi', 1], ['kiran', 5]]) {
    await viewer(id, id);
    await review(id, { rating, text: `By ${id}` });
  }
  const seen = async (query) => (await send('get', `/reviews?${query}`).expect(200)).body.items.map((item) => item.text);
  expect(await seen('show=all')).toEqual(['By kiran', 'By ravi', 'By asha']);
  expect(await seen('show=all&sort=oldest')).toEqual(['By asha', 'By ravi', 'By kiran']);
  expect(await seen('show=unanswered&sort=lowest')).toEqual(['By ravi', 'By asha', 'By kiran']);
  expect(await seen('show=all&sort=lowest&q=By%20a')).toEqual(['By asha']);
  expect(await seen('sort=lowest')).toEqual([]);
  await send('get', '/reviews?sort=highest').expect(400);
});

test('a customer sees when they last saw a film, from paid shows that have begun', async () => {
  const user = await make.user({ clerkId: 'meera', name: 'Meera', email: 'meera@example.com' });
  const film = await make.movie({ title: 'Seen twice' });
  const hall = await make.screen(await make.cinema({ name: 'Other' }));
  const visit = async (hours, status) => {
    const show = await make.show(film, hall, inHours(hours));
    await make.booking(user, show, { reference: `H${hours}`, status, ...(status === 'confirmed' && { confirmedAt: new Date() }) });
    return show.startsAt.toISOString();
  };
  const last = async () => (await request(app).get(`/api/movies/${film.id}/review`).set(as('meera')).expect(200)).body;
  await visit(-5, 'cancelled');
  await visit(5, 'confirmed');
  expect(await last()).toMatchObject({ canReview: false, lastSeen: null });
  await visit(-50, 'confirmed');
  const latest = await visit(-20, 'confirmed');
  expect(await last()).toMatchObject({ canReview: true, lastSeen: latest });
});

test('the home page shows the latest good reviews, without spoilers, reported ones and hidden films', async () => {
  const other = await make.movie({ title: 'Hidden', isActive: false });
  const at = (minutes) => new Date(Date.now() - minutes * 60_000);
  const write = async (text, values = {}, name = 'Asha Rao') => {
    const { id: userId } = await make.user({ name });
    const [row] = await db.insert(reviews).values({ movieId: movie.id, userId, rating: 5, text, ...values }).returning();
    return row;
  };
  const latest = async () => (await request(app).get('/api/reviews/latest').expect(200)).body.items;
  expect(await latest()).toEqual([]);
  await write('Fourth', { createdAt: at(9) });
  await write('Third', { createdAt: at(8), rating: 4 });
  await write('Second', { createdAt: at(7) });
  await write('First', { createdAt: at(6) }, 'Ravi Das');
  await write('', { createdAt: at(1) });
  await write('Weak', { createdAt: at(1), rating: 3 });
  await write('Everyone dies', { createdAt: at(1), spoiler: true });
  await write('Of a hidden film', { createdAt: at(1), movieId: other.id });
  const rude = await write('Rude', { createdAt: at(1) });
  await db.insert(reviewReports).values({ reviewId: rude.id, userId: (await make.user()).id, reason: 'offensive' });
  const items = await latest();
  expect(items.map(({ text }) => text)).toEqual(['First', 'Second', 'Third']);
  // No surname or account id is published.
  expect(items[0]).toEqual({ id: expect.any(String), rating: 5, text: 'First', author: 'Ravi', movie: { id: movie.id, title: movie.title } });
  await send('post', `/reviews/${rude.id}/keep`).expect(200);
  expect((await latest())[0].text).toBe('Rude');
});

test('the page of a film says what its viewers think', async () => {
  const opinion = async (id) => {
    const { stars, reviewCount } = (await request(app).get(`/api/movies/${id}`).expect(200)).body;
    return [stars, reviewCount];
  };
  expect(await opinion(movie.id)).toEqual([null, 0]);
  for (const [clerkId, rating] of [['asha', 4], ['ravi', 5]]) {
    await viewer(clerkId);
    await review(clerkId, { rating, text: 'Good' }).expect(200);
  }
  expect(await opinion(movie.id)).toEqual([4.5, 2]);
  expect(await opinion((await make.movie()).id)).toEqual([null, 0]);
});

test('reviews without a text can be left out, and the totals stay those of all', async () => {
  for (let index = 0; index < 13; index++) {
    await viewer(`person${index}`);
    await review(`person${index}`, { rating: index < 2 ? 1 : 5, text: index % 6 ? `Text ${index}` : '' }).expect(200);
  }
  expect(await list('?text=true')).toMatchObject({ pages: 1, total: 13, written: 10, stars: [2, 0, 0, 0, 11] });
  expect((await list('?text=true')).items.every((item) => item.text)).toBe(true);
  expect(await list()).toMatchObject({ pages: 2, written: 10 });
  const one = await list('?text=true&rating=1');
  expect([one.pages, one.items.map((item) => item.text)]).toEqual([1, ['Text 1']]);
  await request(app).get(`/api/movies/${movie.id}/reviews?text=false`).expect(400);
});

test('staff download the reviews of a list, with its search and order', async () => {
  const [asha, ravi] = [await make.user({ clerkId: 'asha', name: 'Asha' }), await make.user({ clerkId: 'ravi', name: 'Ravi' })];
  const at = (time) => ({ createdAt: new Date(time), updatedAt: new Date(time) });
  const [first] = await db.insert(reviews).values({ movieId: movie.id, userId: asha.id, rating: 2, text: '=Too, long', reply: 'Sorry', ...at('2026-01-10T20:00:00Z') }).returning();
  await db.insert(reviews).values({ movieId: movie.id, userId: ravi.id, rating: 5, text: '', ...at('2026-01-11T20:00:00Z') });
  await db.insert(reviewReports).values({ reviewId: first.id, userId: ravi.id, reason: 'other' });
  const download = async (query = '') => (await send('get', `/reviews/export${query}`).expect(200)).text.trimEnd().split('\r\n').slice(1);
  const rows = ['2026-01-12 01:30,Night Train,Ravi,5,,,0', `2026-01-11 01:30,Night Train,Asha,2,"'=Too, long",Sorry,1`];
  expect(await download('?show=all')).toEqual(rows);
  expect(await download('?show=all&sort=lowest')).toEqual(rows.toReversed());
  expect(await download()).toEqual([rows[1]]);
  expect(await download('?show=all&q=ravi')).toEqual([rows[0]]);
  await send('get', '/reviews/export?page=2').expect(400);
  await request(app).get('/api/admin/reviews/export').set(as('ravi')).expect(403);
});

test('reviews are searched by their text, and the pages follow what was found', async () => {
  const write = async (index, rating, text) => db.insert(reviews).values({ movieId: movie.id, userId: (await make.user({ clerkId: `s${index}` })).id, rating, text });
  for (let index = 0; index < 11; index += 1) await write(index, 5, `Quiet film ${index}`);
  await write(11, 2, 'Too LOUD, 100% noise');
  await write(12, 3, '');
  expect(await list('?q=quiet')).toMatchObject({ pages: 2, total: 13, written: 12 });
  const loud = await list('?q=loud');
  expect([loud.pages, loud.total, loud.items.map((item) => item.rating)]).toEqual([1, 13, [2]]);
  expect((await list('?q=0%25')).items).toHaveLength(1);
  expect(await list('?q=quiet&rating=2')).toMatchObject({ pages: 0, items: [], total: 13 });
  expect((await list('?q=')).pages).toBe(2);
});
