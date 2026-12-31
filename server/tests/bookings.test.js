import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookings, bookingSeats, cinemas, movies, seatHolds } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());

let asha, future, past, seat;

beforeEach(async () => {
  await reset();
  asha = await make.user({ clerkId: 'asha' });
  await make.user({ clerkId: 'ravi' });
  const screen = await make.screen(await make.cinema());
  const movie = await make.movie();
  future = await make.show(movie, screen, inHours(5));
  past = await make.show(movie, screen, inHours(-5));
  [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
});

const get = (path, customer = 'asha') => request(app).get(`/api/bookings${path}`).set(as(customer));
const cancel = (id, customer = 'asha') => request(app).post(`/api/bookings/${id}/cancel`).set(as(customer));

async function held(values) {
  const booking = await make.booking(asha, future, values);
  await db.insert(bookingSeats).values({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 20000 });
  await db.insert(seatHolds).values({ showId: future.id, seatId: seat.id, bookingId: booking.id, heldUntil: values?.status === 'confirmed' ? null : booking.expiresAt });
  return booking;
}

test('details include seats and the time left, but no internal ids of the customer', async () => {
  const booking = await held();
  const { body } = await get(`/${booking.id}`).expect(200);
  expect(body).toMatchObject({ reference: booking.reference, status: 'pending', total: 20000, seats: [{ label: 'A1', category: 'standard', price: 20000 }] });
  expect(body.endsAt).toBe(future.endsAt.toISOString());
  expect(body.movieId).toBe(future.movieId);
  expect(body.secondsLeft).toBeGreaterThan(3590);
  expect(body).not.toHaveProperty('userId');
});

test("another customer's booking cannot be seen or cancelled", async () => {
  const booking = await held();
  await get(`/${booking.id}`, 'ravi').expect(404);
  await cancel(booking.id, 'ravi').expect(404);
  expect((await get('', 'ravi').expect(200)).body.items).toEqual([]);
  expect(await db.select().from(seatHolds)).toHaveLength(1);
  await request(app).get(`/api/bookings/${booking.id}`).expect(401);
});

test('upcoming, past and cancelled bookings are separated and none is lost', async () => {
  const at = { startsAt: past.startsAt };
  await make.booking(asha, future, { reference: 'CONFIRMED', status: 'confirmed', confirmedAt: new Date() });
  await make.booking(asha, future, { reference: 'WAITING' });
  await make.booking(asha, future, { reference: 'TIMEDOUT', expiresAt: inHours(-1) });
  await make.booking(asha, future, { reference: 'CANCELLED', status: 'cancelled' });
  await make.booking(asha, past, { reference: 'WATCHED', status: 'confirmed', confirmedAt: new Date(), ...at });

  const list = async (when) => (await get(`?when=${when}`).expect(200)).body.items;
  expect((await list('upcoming')).map((item) => item.reference).sort()).toEqual(['CONFIRMED', 'WAITING']);
  expect((await list('past')).map((item) => item.reference)).toEqual(['WATCHED']);
  const dropped = await list('cancelled');
  expect(dropped.map((item) => item.reference).sort()).toEqual(['CANCELLED', 'TIMEDOUT']);
  expect(dropped.find((item) => item.reference === 'TIMEDOUT')).toMatchObject({ status: 'expired', secondsLeft: 0 });
});

test('cancelling an unpaid booking frees its seats and can be repeated', async () => {
  const booking = await held();
  expect((await cancel(booking.id).expect(200)).body.status).toBe('cancelled');
  expect(await db.select().from(seatHolds)).toHaveLength(0);
  await cancel(booking.id).expect(200);
});

test('a paid booking can be returned until 2 hours before the show, and is refunded once', async () => {
  const booking = await held({ status: 'confirmed', confirmedAt: new Date(), startsAt: inHours(2.01) });
  await make.payment(booking);
  expect((await get(`/${booking.id}`)).body.canCancel).toBe(true);
  await cancel(booking.id, 'ravi').expect(404);
  const answers = await Promise.all([cancel(booking.id), cancel(booking.id)]);
  for (const { status, body } of answers) expect([status, body.status]).toEqual([200, 'cancelled']);
  expect((await get(`/${booking.id}`)).body).toMatchObject({ refund: 'done', canCancel: false });
  expect(await db.select().from(seatHolds)).toHaveLength(0);
});

test('a paid booking is kept when the show is less than 2 hours away', async () => {
  const booking = await held({ status: 'confirmed', confirmedAt: new Date(), startsAt: inHours(1.99) });
  await make.payment(booking);
  expect((await get(`/${booking.id}`)).body.canCancel).toBe(false);
  expect((await cancel(booking.id).expect(409)).body.error.code).toBe('TOO_LATE_TO_CANCEL');
  expect(await db.select().from(seatHolds)).toHaveLength(1);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, booking.id) })).status).toBe('confirmed');
});

test('one customer can hold unpaid seats for at most 3 shows', async () => {
  const [first] = await Promise.all([1, 2, 3].map(() => make.booking(asha, past)));
  const book = (customer) => request(app).post('/api/bookings').set(as(customer)).send({ showId: future.id, seatIds: [seat.id] });
  expect((await book('asha').expect(409)).body.error.code).toBe('TOO_MANY_HOLDS');
  await db.update(bookings).set({ expiresAt: inHours(-1) }).where(eq(bookings.id, first.id));
  await book('asha').expect(201);
});

test('bookings are found by film, cinema, place or reference, and only among the own ones', async () => {
  await make.booking(asha, future, { reference: 'AAAA2222', movieTitle: '100% Love', cinemaName: 'Galaxy', cinemaAddress: '3 Sea Road, Puri' });
  await make.booking(asha, future, { reference: 'BBBB3333' });
  await make.booking(asha, past, { reference: 'CCCC4444', startsAt: past.startsAt });
  await make.booking(await make.user(), future, { reference: 'AAAA9999', movieTitle: '100% Love' });
  const find = async (q, when = 'upcoming') => (await get(`?when=${when}&q=${encodeURIComponent(q)}`).expect(200)).body.items.map((item) => item.reference);
  for (const q of ['100%', 'galaxy', 'PURI', 'aaaa']) expect(await find(q)).toEqual(['AAAA2222']);
  expect(await find('night')).toEqual(['BBBB3333']);
  expect(await find('night', 'cancelled')).toEqual(['CCCC4444']);
  expect(await find('_')).toEqual([]);
  await get(`?q=${'x'.repeat(101)}`).expect(400);
});

test('a booking has the current phone number and message of its cinema', async () => {
  const booking = await held();
  expect((await get(`/${booking.id}`).expect(200)).body).toMatchObject({ cinemaPhone: null, cinemaNotice: null });
  await db.update(cinemas).set({ phone: '0674 123456', notice: 'The lift is broken' });
  expect((await get(`/${booking.id}`).expect(200)).body).toMatchObject({ cinemaPhone: '0674 123456', cinemaNotice: 'The lift is broken' });
});

test('a booking says whether its film still has a page', async () => {
  const booking = await held();
  expect((await get(`/${booking.id}`).expect(200)).body).toMatchObject({ movieId: future.movieId, isFilmListed: true });
  await db.update(movies).set({ isActive: false });
  expect((await get(`/${booking.id}`).expect(200)).body.isFilmListed).toBe(false);
});

test('a booking says which cinema it is for and whether that still has a page', async () => {
  const booking = await held();
  const [cinema] = await db.select().from(cinemas);
  expect((await get(`/${booking.id}`).expect(200)).body).toMatchObject({ cinemaId: cinema.id, isCinemaListed: true });
  await db.update(cinemas).set({ isActive: false });
  expect((await get(`/${booking.id}`).expect(200)).body.isCinemaListed).toBe(false);
});

test('past bookings are narrowed to a year by the calendar in India', async () => {
  const screen = await make.screen(await make.cinema({ name: 'Palace' }));
  const movie = await make.movie({ title: 'Reel' });
  const see = async (reference, time) => {
    const show = await make.show(movie, screen, new Date(time));
    await make.booking(asha, show, { reference, status: 'confirmed', confirmedAt: new Date(time), startsAt: new Date(time) });
  };
  await see('LASTDAY2', '2025-01-01T00:30:00+05:30');
  await see('NEWYEAR2', '2024-12-31T20:00:00+05:30');
  const found = async (year) => (await get(`?when=past&year=${year}`).expect(200)).body.items.map((item) => item.reference);
  expect(await found(2025)).toEqual(['LASTDAY2']);
  expect(await found(2024)).toEqual(['NEWYEAR2']);
  expect(await found(2023)).toEqual([]);
  await get('?when=past&year=old').expect(400);
});
