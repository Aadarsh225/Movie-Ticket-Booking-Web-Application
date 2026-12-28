import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { seats } from '../src/db/schema.js';
import { factories } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let cinema;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  cinema = await make.cinema();
});

const rows = [
  { row: 'B', category: 'recliner', numbers: [2, 1] },
  { row: 'A', category: 'standard', numbers: [1, 2, 4] },
];
const create = (change) => send('post', '/screens', { cinemaId: cinema.id, name: 'Screen 1', rows, ...change });
const labels = (screen) => screen.seats.map((seat) => `${seat.row}${seat.number}${seat.category[0]}`);

test('a screen is created with its seats in order', async () => {
  const { body } = await create().expect(201);
  expect(labels(body)).toEqual(['A1s', 'A2s', 'A4s', 'B1r', 'B2r']);
  expect(body.layoutLocked).toBe(false);
});

test.each([
  ['no rows', []],
  ['a row without seats', [{ row: 'A', category: 'standard', numbers: [] }]],
  ['a repeated seat', [{ row: 'A', category: 'standard', numbers: [1, 1] }]],
  ['a repeated row', [{ row: 'A', category: 'standard', numbers: [1] }, { row: 'A', category: 'premium', numbers: [2] }]],
  ['a bad row name', [{ row: 'a1', category: 'standard', numbers: [1] }]],
  ['an unknown category', [{ row: 'A', category: 'sofa', numbers: [1] }]],
  ['a seat number of zero', [{ row: 'A', category: 'standard', numbers: [0] }]],
])('%s is refused', async (name, badRows) => {
  await create({ rows: badRows }).expect(400);
});

test('repeated names and unknown cinemas are refused without leaving seats behind', async () => {
  await create().expect(201);
  expect((await create().expect(409)).body.error.code).toBe('SCREEN_EXISTS');
  expect((await create({ cinemaId: '00000000-0000-4000-8000-000000000000' }).expect(404)).body.error.code).toBe('CINEMA_NOT_FOUND');
  expect(await db.select().from(seats)).toHaveLength(5);
});

test('the layout can be replaced until the screen has a showtime', async () => {
  const { body: screen } = await create();
  const next = [{ row: 'A', category: 'premium', numbers: [1] }];
  expect(labels((await send('put', `/screens/${screen.id}/layout`, { rows: next }).expect(200)).body)).toEqual(['A1p']);

  await make.show(await make.movie(), screen);
  expect((await send('put', `/screens/${screen.id}/layout`, { rows }).expect(409)).body.error.code).toBe('LAYOUT_LOCKED');
  const { body } = await send('get', `/screens/${screen.id}`).expect(200);
  expect(body.layoutLocked).toBe(true);
  expect(labels(body)).toEqual(['A1p']);
});

test('screens can be renamed, and are archived only when they have showtimes', async () => {
  const { body: unused } = await create();
  const { body: used } = await create({ name: 'Screen 2' });
  await send('patch', `/screens/${unused.id}`, { name: 'Screen 2' }).expect(409);
  await send('patch', `/screens/${unused.id}`, { name: 'Gold' }).expect(200);
  await make.show(await make.movie(), used);
  expect((await send('delete', `/screens/${unused.id}`).expect(200)).body.result).toBe('deleted');
  expect((await send('delete', `/screens/${used.id}`).expect(200)).body.result).toBe('archived');
});

test('customers are refused', async () => {
  await request(app).post('/api/admin/screens').set(as('customer')).send({ cinemaId: cinema.id, name: 'X', rows }).expect(403);
});

test('a seat out of order cannot be booked and does not count, until it is repaired', async () => {
  const { body: screen } = await create();
  const show = await make.show(await make.movie(), screen);
  const [a1, a2] = screen.seats;
  const setBroken = (...list) => send('put', `/screens/${screen.id}/out-of-order`, { seatIds: list.map((seat) => seat.id) });
  const book = (...list) => request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: list.map((seat) => seat.id) });
  const free = async () => (await request(app).get(`/api/shows/${show.id}/seats`)).body.items.filter((seat) => seat.available).length;
  const counts = async () => (({ seatCount, takenSeats }) => [seatCount, takenSeats])((await request(app).get(`/api/shows/${show.id}`)).body);

  expect((await setBroken(a1).expect(200)).body.seats.filter((seat) => seat.outOfOrder).map((seat) => seat.id)).toEqual([a1.id]);
  const { error } = (await book(a1, a2).expect(409)).body;
  expect(error).toMatchObject({ code: 'SEATS_TAKEN', details: { seats: ['A1'] } });
  expect([await free(), await counts()]).toEqual([4, [4, 0]]);

  // A ticket that is already sold stays, and staff are told.
  await book(a2).expect(201);
  expect(await counts()).toEqual([4, 1]);
  const { body } = await setBroken(a2).expect(200);
  expect(body.affected).toMatchObject([{ seat: 'A2', movieTitle: 'Night Train' }]);
  expect([await free(), await counts()]).toEqual([4, [4, 0]]);
  expect((await setBroken().expect(200)).body.affected).toEqual([]);
  expect(await counts()).toEqual([5, 1]);
});

test('seats of another screen, repeated seats and customers are refused', async () => {
  const { body: screen } = await create();
  const { body: other } = await create({ name: 'Screen 2' });
  const [seat] = other.seats;
  await send('put', `/screens/${screen.id}/out-of-order`, { seatIds: [seat.id] }).expect(400);
  await send('put', `/screens/${other.id}/out-of-order`, { seatIds: [seat.id, seat.id] }).expect(400);
  await request(app).put(`/api/admin/screens/${other.id}/out-of-order`).set(as('asha')).send({ seatIds: [seat.id] }).expect(403);
  expect((await send('get', `/screens/${other.id}`)).body.seats.some((item) => item.outOfOrder)).toBe(false);
});

test('wheelchair spaces are set by staff only, shown to customers and still bookable', async () => {
  const { body: screen } = await create();
  const show = await make.show(await make.movie(), screen);
  const [a1, a2] = screen.seats;
  const setSpaces = (...list) => send('put', `/screens/${screen.id}/wheelchair`, { seatIds: list.map((seat) => seat.id) });
  const spaces = async () => (await request(app).get(`/api/shows/${show.id}/seats`)).body.items.filter((seat) => seat.wheelchair).map((seat) => [seat.id, seat.available]);

  await send('put', `/screens/${screen.id}/out-of-order`, { seatIds: [a2.id] }).expect(200);
  const { body } = await setSpaces(a1).expect(200);
  // One list does not change the other.
  expect(body.seats.map((seat) => [seat.wheelchair, seat.outOfOrder]).slice(0, 2)).toEqual([[true, false], [false, true]]);
  expect(await spaces()).toEqual([[a1.id, true]]);
  await request(app).put(`/api/admin/screens/${screen.id}/wheelchair`).set(as('asha')).send({ seatIds: [] }).expect(403);
  await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [a1.id] }).expect(201);
  await setSpaces().expect(200);
  expect(await spaces()).toEqual([]);
});
