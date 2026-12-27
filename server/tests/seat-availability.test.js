import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { holdSeats } from '../src/services/seats.js';
import { factories, inHours } from './factories.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = createApp({ env: { CLIENT_URL: 'http://localhost:5173' }, db });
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
  expect(Object.keys(response.body.items[0]).sort()).toEqual(['available', 'category', 'id', 'number', 'row']);
  expect(response.headers['cache-control']).toBe('no-store');
});

test('seats of a show that has started are not served', async () => {
  const show = await make.show(await make.movie(), await make.screen(await make.cinema()), inHours(-1));
  await request(app).get(`/api/shows/${show.id}/seats`).expect(404);
});
