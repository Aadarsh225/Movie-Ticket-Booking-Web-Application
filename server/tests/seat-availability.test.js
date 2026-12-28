import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { holdSeats } from '../src/services/seats.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
beforeEach(reset);
afterAll(() => pool.end());

test('seats are in cinema order and show live availability without customer data', async () => {
  const screen = await make.screen(await make.cinema());
  const movie = await make.movie();
  const show = await make.show(movie, screen);
  const otherShow = await make.show(movie, screen, inHours(20));
  const seats = await make.seats(screen, [
    { row: 'AA', number: 1, category: 'recliner' },
    { row: 'B', number: 1 },
    { row: 'A', number: 10 },
    { row: 'A', number: 2 },
    { row: 'A', number: 1 },
  ]);
  const seatId = (row, number) => seats.find((seat) => seat.row === row && seat.number === number).id;
  const user = await make.user();
  const hold = async (forShow, seat, heldUntil) =>
    holdSeats(db, { showId: forShow.id, seatIds: [seat], bookingId: (await make.booking(user, forShow)).id, heldUntil });
  await hold(show, seatId('A', 1), inHours(1));
  await hold(show, seatId('A', 2), inHours(-1));
  await hold(show, seatId('B', 1), null);
  await hold(otherShow, seatId('AA', 1), null);

  const response = await request(app).get(`/api/shows/${show.id}/seats`).expect(200);
  expect(response.body.items.map((seat) => [`${seat.row}${seat.number}`, seat.available])).toEqual([
    ['A1', false],
    ['A2', true],
    ['A10', true],
    ['B1', false],
    ['AA1', true],
  ]);
  expect(Object.keys(response.body.items[0]).sort()).toEqual(['available', 'category', 'id', 'number', 'row', 'wheelchair']);
  expect(response.headers['cache-control']).toBe('no-store');
});

test('seats of a show that has started are not served', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()), inHours(-1));
  await request(app).get(`/api/shows/${show.id}/seats`).expect(404);
});

test('customers see their own unpaid seats as available, but not their paid ones', async () => {
  const screen = await make.screen(await make.cinema());
  const show = await make.show(await make.movie(), screen);
  const [unpaid, paid] = await make.seats(screen, [{ row: 'A', number: 1 }, { row: 'A', number: 2 }]);
  const user = await make.user({ clerkId: 'asha' });
  for (const [seat, heldUntil] of [[unpaid, inHours(1)], [paid, null]]) {
    await holdSeats(db, { showId: show.id, seatIds: [seat.id], bookingId: (await make.booking(user, show)).id, heldUntil });
  }
  const seen = async (headers = {}) => (await request(app).get(`/api/shows/${show.id}/seats`).set(headers)).body.items.map((seat) => seat.available);
  expect(await seen(as('asha'))).toEqual([true, false]);
  expect(await seen(as('ravi'))).toEqual([false, false]);
  expect(await seen()).toEqual([false, false]);
});
