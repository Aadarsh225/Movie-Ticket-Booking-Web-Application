import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { seatHolds } from '../src/db/schema.js';
import { holdSeats, releaseSeats } from '../src/services/seats.js';
import { factories, inHours } from './factories.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
afterAll(() => pool.end());

let user, show, seat;

beforeEach(async () => {
  await reset();
  user = await make.user();
  const screen = await make.screen(await make.cinema());
  show = await make.show(await make.movie(), screen);
  const rows = await make.seats(screen, [1, 2, 3, 4, 5, 6].map((number) => ({ row: 'A', number })));
  seat = Object.fromEntries(rows.map((row) => [`${row.row}${row.number}`, row.id]));
});

async function hold(labels, heldUntil = inHours(1)) {
  const booking = await make.booking(user, show);
  await db.transaction((tx) => holdSeats(tx, { showId: show.id, seatIds: labels.map((label) => seat[label]), bookingId: booking.id, heldUntil }));
  return booking;
}

const holds = () => db.select().from(seatHolds);

test('50 simultaneous requests for one seat have exactly one winner', async () => {
  const results = await Promise.allSettled(Array.from({ length: 50 }, () => hold(['A1'])));
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  const failures = results.filter((result) => result.status === 'rejected');
  expect(failures.every(({ reason }) => reason.code === 'SEATS_TAKEN')).toBe(true);
  expect(await holds()).toHaveLength(1);
});

test('overlapping groups never partly succeed or deadlock', async () => {
  const groups = [['A1', 'A2', 'A3'], ['A3', 'A2'], ['A3', 'A4', 'A5'], ['A5', 'A1'], ['A6', 'A4'], ['A2', 'A6']];
  for (let round = 0; round < 10; round++) {
    await db.delete(seatHolds);
    const attempts = [...groups, ...groups].map(async (labels) => ({ labels, booking: await hold(labels) }));
    const results = await Promise.allSettled(attempts);
    const winners = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    const failures = results.filter((result) => result.status === 'rejected');

    expect(winners.length).toBeGreaterThan(0);
    expect(failures.map(({ reason }) => reason.code)).toEqual(failures.map(() => 'SEATS_TAKEN'));
    const rows = await holds();
    expect(rows).toHaveLength(winners.reduce((sum, { labels }) => sum + labels.length, 0));
    for (const { labels, booking } of winners) {
      expect(rows.filter((row) => row.bookingId === booking.id).map((row) => row.seatId).sort()).toEqual(labels.map((label) => seat[label]).sort());
    }
  }
});

test('a conflict names only the seats that are taken', async () => {
  await hold(['A2']);
  await expect(hold(['A1', 'A2', 'A3'])).rejects.toMatchObject({ status: 409, details: { seats: ['A2'] } });
  expect(await holds()).toHaveLength(1);
});

test('an expired hold can be taken over by only one of many customers', async () => {
  await hold(['A1'], inHours(-1));
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => hold(['A1'])));
  const winners = results.filter((result) => result.status === 'fulfilled');
  expect(winners).toHaveLength(1);
  expect((await holds())[0].bookingId).toBe(winners[0].value.id);
});

test('a paid seat can never be taken over', async () => {
  const paid = await hold(['A1'], null);
  await expect(hold(['A1'])).rejects.toMatchObject({ code: 'SEATS_TAKEN' });
  expect((await holds())[0].bookingId).toBe(paid.id);
});

test('releasing a booking frees only its own seats', async () => {
  const first = await hold(['A1', 'A2']);
  const second = await hold(['A3']);
  await releaseSeats(db, first.id);
  expect(await db.select().from(seatHolds).where(eq(seatHolds.bookingId, second.id))).toHaveLength(1);
  await hold(['A1', 'A2']);
});

test('the same seat can be held for different shows', async () => {
  await hold(['A1']);
  show = await make.show(await make.movie(), { id: show.screenId }, inHours(20));
  await hold(['A1']);
  expect(await holds()).toHaveLength(2);
});
