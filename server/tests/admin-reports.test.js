import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookingSeats, bookingSnacks, movies, payments, screens, seatHolds, shows, snacks } from '../src/db/schema.js';
import { indianDate } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let customer, seats, night, paper;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  customer = await make.user();
  const screen = await make.screen(await make.cinema());
  seats = await make.seats(screen, [{ row: 'A', number: 1 }, { row: 'A', number: 2 }]);
  night = await make.show(await make.movie(), screen, inHours(5));
  const other = await make.screen(await make.cinema({ name: 'Galaxy' }));
  paper = await make.show(await make.movie({ title: 'Paper Moons' }), other, inHours(-50));
});

// A booking of `tickets` seats with one payment.
async function sale(show, total, confirmedAt, { tickets = 1, payment = 'paid', status = 'confirmed' } = {}) {
  const booking = await make.booking(customer, show, { total, status, confirmedAt });
  await db.insert(bookingSeats).values(seats.slice(0, tickets).map((seat) => ({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 100 })));
  await make.payment(booking, { status: payment });
}

test('statistics count only money that was kept', async () => {
  await sale(night, 50000, new Date(), { tickets: 2 });
  await sale(paper, 20000, inHours(-49));
  await sale(night, 70000, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 80000, null, { payment: 'pending', status: 'pending' });
  await sale(night, 90000, null, { payment: 'paid', status: 'expired' });

  const { body } = await send('get', '/reports/stats').expect(200);
  expect(body).toEqual({
    total: { revenue: 70000, bookings: 2, tickets: 3 },
    today: { revenue: 50000, bookings: 1, tickets: 2 },
    week: { revenue: 70000, bookings: 2, tickets: 3, customers: 1 },
    weekBefore: { revenue: 0, bookings: 0, tickets: 0, customers: 0 },
    customers: 1,
    activeMovies: 2,
    unplannedMovies: 1,
    upcomingShows: 1,
    lastShowAt: night.startsAt.toISOString(),
    refundsDue: 0,
  });
});

test('statistics are zero before the first sale', async () => {
  const { body } = await send('get', '/reports/stats').expect(200);
  expect(body.total).toEqual({ revenue: 0, bookings: 0, tickets: 0 });
});

const day = indianDate;

test('the revenue report groups sales by day, movie and cinema, and agrees with the statistics', async () => {
  await sale(night, 50000, new Date(), { tickets: 2 });
  await sale(night, 10000, new Date());
  await sale(paper, 20000, inHours(-49));
  await sale(night, 70000, new Date(), { payment: 'refunded', status: 'cancelled' });

  const { body } = await send('get', `/reports/revenue?from=${day(inHours(-49))}&to=${day(new Date())}`).expect(200);
  const now = { revenue: 60000, bookings: 2, tickets: 3 };
  const before = { revenue: 20000, bookings: 1, tickets: 1 };
  expect(body.days).toEqual([{ date: day(new Date()), ...now }, { date: day(inHours(-49)), ...before }]);
  expect(body.movies).toMatchObject([{ name: 'Night Train', ...now }, { name: 'Paper Moons', ...before }]);
  expect(body.cinemas).toMatchObject([{ name: 'Regal', city: 'Bhubaneswar', ...now }, { name: 'Galaxy', ...before }]);
  expect(body.total).toEqual((await send('get', '/reports/stats')).body.total);
});

test('days follow Indian time and both ends of the range are included', async () => {
  await sale(night, 100, new Date('2026-03-09T18:29:59Z')); // 9 March, 11:59 pm
  await sale(night, 200, new Date('2026-03-09T18:30:00Z')); // 10 March, midnight
  await sale(night, 400, new Date('2026-03-11T18:29:59Z')); // 11 March, 11:59 pm
  await sale(night, 800, new Date('2026-03-11T18:30:00Z')); // 12 March, midnight
  const { body } = await send('get', '/reports/revenue?from=2026-03-10&to=2026-03-11').expect(200);
  expect(body.days.map(({ date, revenue }) => [date, revenue])).toEqual([['2026-03-11', 400], ['2026-03-10', 200]]);
  expect(body.total.revenue).toBe(600);
});

test.each(['', 'from=2026-03-11&to=2026-03-10', 'from=2026-02-30&to=2026-03-10'])('range "%s" is refused', async (query) => {
  await send('get', `/reports/revenue?${query}`).expect(400);
});

test('customers are refused', async () => {
  await request(app).get('/api/admin/reports/revenue').set(as('customer')).expect(403);
  await request(app).get('/api/admin/reports/stats').set(as('customer')).expect(403);
});

test('the seating report counts paid seats of shows that took place or will', async () => {
  const hold = async (show, seat, heldUntil) => db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: (await make.booking(customer, show)).id, heldUntil });
  await hold(night, seats[0], null);
  await hold(night, seats[1], inHours(1));
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  const later = await make.show(await db.query.movies.findFirst({ where: eq(movies.id, night.movieId) }), screen, inHours(10));
  await hold(later, seats[0], null);
  await hold(later, seats[1], null);
  await make.show(await make.movie({ title: 'Cancelled' }), screen, inHours(15), { cancelledAt: new Date() });

  const report = async (from, to) => (await send('get', `/reports/occupancy?from=${day(from)}&to=${day(to)}`).expect(200)).body;
  const body = await report(inHours(-72), inHours(24));
  expect(body.total).toEqual({ shows: 3, seats: 4, sold: 3 });
  // The other film plays on a screen without seats, which must not break the sums.
  expect(body.movies).toMatchObject([{ name: 'Night Train', shows: 2, seats: 4, sold: 3 }, { name: 'Paper Moons', shows: 1, seats: 0, sold: 0 }]);
  expect(body.cinemas.map((cinema) => [cinema.name, cinema.sold])).toEqual([['Regal', 3], ['Galaxy', 0]]);
  expect(await report(inHours(500), inHours(600))).toEqual({ total: { shows: 0, seats: 0, sold: 0 }, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], formats: [], languages: [], screens: [], movies: [], cinemas: [] });
  await send('get', '/reports/occupancy?from=2027-02-01&to=2027-01-01').expect(400);
  await request(app).get('/api/admin/reports/occupancy?from=2027-01-01&to=2027-01-02').set(as('asha')).expect(403);
});

test('the seating report groups shows by weekday and time of day in Indian time', async () => {
  const film = await make.movie();
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  const starts = {
    '2027-03-01T04:59:00+05:30': 1, // Monday, night
    '2027-03-01T11:59:00+05:30': 0, // Monday, morning
    '2027-03-02T12:00:00+05:30': 1, // Tuesday, afternoon
    '2027-03-07T17:00:00+05:30': 2, // Sunday, evening
    '2027-03-07T21:00:00+05:30': 0, // Sunday, night
  };
  for (const [start, sold] of Object.entries(starts)) {
    const show = await make.show(film, screen, new Date(start));
    for (const seat of seats.slice(0, sold)) await db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: (await make.booking(customer, show)).id, heldUntil: null });
  }
  const { body } = await send('get', '/reports/occupancy?from=2027-03-01&to=2027-03-07').expect(200);
  expect(body.total).toEqual({ shows: 5, seats: 10, sold: 4 });
  expect(body.weekdays).toEqual([
    { id: 1, shows: 2, seats: 4, sold: 1 },
    { id: 2, shows: 1, seats: 2, sold: 1 },
    { id: 7, shows: 2, seats: 4, sold: 2 },
  ]);
  expect(body.times).toEqual([
    { id: 'morning', shows: 1, seats: 2, sold: 0 },
    { id: 'afternoon', shows: 1, seats: 2, sold: 1 },
    { id: 'evening', shows: 1, seats: 2, sold: 2 },
    { id: 'night', shows: 2, seats: 4, sold: 1 },
  ]);
});

test('the last 7 days and the 7 before them share no sale or new customer and leave out refunds', async () => {
  const day = 24;
  await sale(night, 100, inHours(-7 * day + 0.1));
  await sale(night, 200, inHours(-7 * day - 0.1), { tickets: 2 });
  await sale(night, 400, inHours(-14 * day + 0.1));
  await sale(night, 800, inHours(-14 * day - 0.1));
  await sale(night, 1600, inHours(-8 * day), { payment: 'refunded', status: 'cancelled' });
  for (const [hours, role] of [[-7 * day + 0.1], [-7 * day - 0.1], [-14 * day + 0.1], [-14 * day + 0.2], [-14 * day - 0.1], [-1, 'admin']]) await make.user({ role, createdAt: inHours(hours) });
  const { body } = await send('get', '/reports/stats').expect(200);
  expect(body.week).toEqual({ revenue: 100, bookings: 1, tickets: 1, customers: 2 });
  expect(body.weekBefore).toEqual({ revenue: 600, bookings: 2, tickets: 3, customers: 3 });
});

test('the last upcoming showtime leaves out cancelled ones, and is empty without any', async () => {
  await db.update(shows).set({ cancelledAt: new Date() }).where(eq(shows.id, night.id));
  expect((await send('get', '/reports/stats')).body).toMatchObject({ upcomingShows: 0, lastShowAt: null });
});

test('the revenue report has the sales of as many days before, and only the same part of days that are not over', async () => {
  await sale(night, 100, new Date('2026-03-07T18:29:59Z')); // 7 March, 11:59 pm
  await sale(night, 200, new Date('2026-03-07T18:30:00Z')); // 8 March, midnight
  await sale(night, 400, new Date('2026-03-09T18:29:59Z'), { tickets: 2 }); // 9 March, 11:59 pm
  await sale(night, 800, new Date('2026-03-09T18:30:00Z')); // 10 March, midnight
  const past = (await send('get', '/reports/revenue?from=2026-03-10&to=2026-03-11').expect(200)).body;
  expect(past.total.revenue).toBe(800);
  expect(past.before).toEqual({ revenue: 600, bookings: 2, tickets: 3 });

  await sale(night, 1000, inHours(-48.1));
  await sale(night, 2000, inHours(-47.9));
  const running = (await send('get', `/reports/revenue?from=${day(inHours(-24))}&to=${day(new Date())}`).expect(200)).body;
  expect(running.before.revenue).toBe(1000);
});

test('the revenue report says what the snacks were worth, only where the money was kept', async () => {
  const [cola] = await db.insert(snacks).values({ name: 'Cola', price: 9000 }).returning();
  await sale(night, 50000, new Date());
  await sale(night, 60000, new Date());
  await sale(night, 70000, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 80000, inHours(-72));
  for (const { id, total } of await db.query.bookings.findMany()) if (total !== 60000) await db.insert(bookingSnacks).values({ bookingId: id, snackId: cola.id, name: 'Cola', price: 9000, quantity: 2 });
  const today = indianDate(new Date());
  const worth = async (from) => (await send('get', `/reports/revenue?from=${from}&to=${today}`).expect(200)).body.snacks;
  expect(await worth(today)).toBe(18000);
  expect(await worth(indianDate(inHours(-72)))).toBe(36000);
});

test('the revenue report says what was refunded, by the day the money went back', async () => {
  await sale(night, 50000, inHours(-72), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 30000, inHours(-72), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 20000, inHours(-72), { status: 'cancelled' });
  const back = (total, at) => db.update(payments).set({ refundRequestedAt: at }).where(eq(payments.amount, total));
  await back(50000, new Date());
  await back(30000, inHours(-72));
  // Asked for, but it has not gone through.
  await back(20000, new Date());
  const today = indianDate(new Date());
  const refunded = async (from) => {
    const { refunds, refundedAmount } = (await send('get', `/reports/revenue?from=${from}&to=${today}`).expect(200)).body;
    return [refunds, refundedAmount];
  };
  expect(await refunded(today)).toEqual([1, 50000]);
  expect(await refunded(indianDate(inHours(-72)))).toEqual([2, 80000]);
});

test('the revenue report says what each seat type was worth, only where the money was kept', async () => {
  await sale(night, 45100, new Date(), { tickets: 2 });
  await sale(night, 100, new Date());
  await sale(night, 70000, new Date(), { tickets: 2, payment: 'refunded', status: 'cancelled' });
  await sale(night, 80000, inHours(-72), { tickets: 2 });
  await db.update(bookingSeats).set({ category: 'recliner', price: 45000 }).where(eq(bookingSeats.seatId, seats[1].id));
  const today = indianDate(new Date());
  const { body } = await send('get', `/reports/revenue?from=${today}&to=${today}`).expect(200);
  expect(body.seatTypes).toEqual([{ category: 'standard', tickets: 2, worth: 200 }, { category: 'recliner', tickets: 1, worth: 45000 }]);
});

test('the seating report groups shows by format', async () => {
  const film = await make.movie();
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  for (const [index, [format, sold]] of [['IMAX 3D', 2], ['2D', 1], ['3D', 0], ['2D', 0]].entries()) {
    const show = await make.show(film, screen, new Date(`2027-03-0${index + 1}T12:00:00+05:30`), { format });
    for (const seat of seats.slice(0, sold)) await db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: (await make.booking(customer, show)).id, heldUntil: null });
  }
  const { body } = await send('get', '/reports/occupancy?from=2027-03-01&to=2027-03-07').expect(200);
  expect(body.formats).toEqual([
    { id: '2D', shows: 2, seats: 4, sold: 1 },
    { id: '3D', shows: 1, seats: 2, sold: 0 },
    { id: 'IMAX 3D', shows: 1, seats: 2, sold: 2 },
  ]);
});

test('the revenue report counts the Indian days between paying and the show', async () => {
  const starts = new Date('2026-03-10T00:30:00+05:30');
  const show = await make.show(await make.movie(), await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) }), starts);
  const paidAt = {
    '2026-03-10T00:01:00+05:30': 1, // the same day
    '2026-03-09T23:59:00+05:30': 2, // half an hour earlier, but the day before
    '2026-03-08T12:00:00+05:30': 4,
    '2026-03-07T12:00:00+05:30': 8,
    '2026-03-06T12:00:00+05:30': 16,
    '2026-03-03T00:01:00+05:30': 32,
    '2026-03-02T23:59:00+05:30': 64,
  };
  for (const [at, total] of Object.entries(paidAt)) await sale(show, total, new Date(at));
  await sale(show, 128, new Date('2026-03-02T12:00:00+05:30'), { payment: 'refunded', status: 'cancelled' });
  const { body } = await send('get', '/reports/revenue?from=2026-03-01&to=2026-03-10').expect(200);
  expect(body.leadTimes.map(({ id, revenue, bookings }) => [id, revenue, bookings])).toEqual([[0, 1, 1], [1, 2, 1], [2, 12, 2], [3, 48, 2], [4, 64, 1]]);
});

test('the revenue report lists the snacks sold in the dates, the highest worth first', async () => {
  const [cola, popcorn] = await db.insert(snacks).values([{ name: 'Cola', price: 9000 }, { name: 'Popcorn', price: 15000 }]).returning();
  await sale(night, 1, new Date());
  await sale(night, 2, new Date());
  await sale(night, 3, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 4, inHours(-72));
  // Bought at an older price.
  const order = { 1: [[cola, 1, 9000], [popcorn, 1, 10000]], 2: [[cola, 2, 9000]], 3: [[popcorn, 9, 15000]], 4: [[popcorn, 9, 15000]] };
  for (const { id, total } of await db.query.bookings.findMany()) await db.insert(bookingSnacks).values(order[total].map(([snack, quantity, price]) => ({ bookingId: id, snackId: snack.id, name: snack.name, price, quantity })));
  const today = indianDate(new Date());
  const { body } = await send('get', `/reports/revenue?from=${today}&to=${today}`).expect(200);
  expect(body.snackItems).toEqual([{ id: cola.id, name: 'Cola', quantity: 3, worth: 27000 }, { id: popcorn.id, name: 'Popcorn', quantity: 1, worth: 10000 }]);
  expect(body.snacks).toBe(37000);
});

test('the revenue report tells new customers from those who had booked before the dates', async () => {
  const asha = customer;
  // Twice today and never before, so new, and counted once.
  await sale(night, 100, new Date());
  await sale(night, 100, new Date());
  customer = await make.user({ clerkId: 'ravi' });
  await sale(night, 100, new Date());
  await sale(paper, 100, inHours(-49));
  // A booking that was refunded does not make someone a customer, neither before nor now.
  customer = await make.user({ clerkId: 'meera' });
  await sale(night, 100, new Date());
  await sale(paper, 100, inHours(-49), { payment: 'refunded', status: 'cancelled' });
  customer = await make.user({ clerkId: 'kiran' });
  await sale(night, 100, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(paper, 100, inHours(-49));
  const known = async (from, to) => (await send('get', `/reports/revenue?from=${from}&to=${to}`).expect(200)).body.customers;
  const today = indianDate(new Date());
  expect(await known(today, today)).toEqual({ all: 3, known: 1 });
  expect(await known(indianDate(inHours(-96)), today)).toEqual({ all: 4, known: 0 });
  customer = asha;
});

test('the seating report groups shows by their own language, the fullest first', async () => {
  const film = await make.movie({ language: 'en' });
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  for (const [index, [language, sold]] of [['hi', 1], ['or', 2], ['hi', 0], ['en', 0]].entries()) {
    const show = await make.show(film, screen, new Date(`2027-03-0${index + 1}T12:00:00+05:30`), { language });
    for (const seat of seats.slice(0, sold)) await db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: (await make.booking(customer, show)).id, heldUntil: null });
  }
  const { body } = await send('get', '/reports/occupancy?from=2027-03-01&to=2027-03-07').expect(200);
  expect(body.languages).toEqual([
    { id: 'or', shows: 1, seats: 2, sold: 2 },
    { id: 'hi', shows: 2, seats: 4, sold: 1 },
    { id: 'en', shows: 1, seats: 2, sold: 0 },
  ]);
});

test('the seating report counts the tickets checked in, only for shows that are over', async () => {
  const film = await make.movie();
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  const book = async (show, tickets, values) => {
    const booking = await make.booking(customer, show, { status: 'confirmed', confirmedAt: new Date(), ...values });
    await db.insert(bookingSeats).values(seats.slice(0, tickets).map((seat) => ({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 100 })));
  };
  const over = await make.show(film, screen, inHours(-30));
  await book(over, 2, { checkedInAt: new Date() });
  await book(over, 1);
  await book(over, 2, { status: 'cancelled' });
  // Still running, planned, and outside the dates.
  await book(await make.show(film, screen, inHours(-1)), 1, { checkedInAt: new Date() });
  await book(night, 1);
  await book(await make.show(film, screen, inHours(-500)), 1, { checkedInAt: new Date() });
  const { body } = await send('get', `/reports/occupancy?from=${indianDate(inHours(-72))}&to=${indianDate(inHours(24))}`).expect(200);
  expect(body.attendance).toEqual({ sold: 3, arrived: 2 });
});

test('the revenue report groups the money that was kept by format', async () => {
  await db.update(shows).set({ format: 'IMAX 3D' }).where(eq(shows.id, night.id));
  await sale(night, 100, new Date(), { tickets: 2 });
  await sale(night, 200, new Date());
  await sale(paper, 400, new Date());
  await sale(night, 800, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(paper, 1600, inHours(-72));
  const today = indianDate(new Date());
  const { body } = await send('get', `/reports/revenue?from=${today}&to=${today}`).expect(200);
  expect(body.formats).toEqual([{ id: '2D', revenue: 400, bookings: 1, tickets: 1 }, { id: 'IMAX 3D', revenue: 300, bookings: 2, tickets: 3 }]);
});

test('the seating report groups shows by screen, the fullest first', async () => {
  const screen = await db.query.screens.findFirst({ where: eq(screens.id, night.screenId) });
  const second = await make.screen({ id: screen.cinemaId }, { name: 'Screen 2' });
  const [seat] = await make.seats(second, [{ row: 'A', number: 1 }]);
  const show = await make.show(await make.movie(), second, new Date('2027-03-01T12:00:00+05:30'));
  await make.show(await make.movie(), screen, new Date('2027-03-01T12:00:00+05:30'));
  await db.insert(seatHolds).values({ showId: show.id, seatId: seat.id, bookingId: (await make.booking(customer, show)).id, heldUntil: null });
  const { body } = await send('get', '/reports/occupancy?from=2027-03-01&to=2027-03-07').expect(200);
  expect(body.screens).toEqual([
    { id: second.id, name: 'Screen 2', cinema: 'Regal', shows: 1, seats: 1, sold: 1 },
    { id: screen.id, name: 'Screen 1', cinema: 'Regal', shows: 1, seats: 2, sold: 0 },
  ]);
});

test('the revenue report groups the money that was kept by language, the best first', async () => {
  await db.update(shows).set({ language: 'en' }).where(eq(shows.id, night.id));
  await db.update(shows).set({ language: 'or' }).where(eq(shows.id, paper.id));
  await sale(night, 100, new Date(), { tickets: 2 });
  await sale(night, 200, new Date());
  await sale(paper, 400, new Date());
  await sale(night, 800, new Date(), { payment: 'refunded', status: 'cancelled' });
  await sale(night, 1600, inHours(-72));
  const today = indianDate(new Date());
  const { body } = await send('get', `/reports/revenue?from=${today}&to=${today}`).expect(200);
  expect(body.languages).toEqual([{ id: 'or', revenue: 400, bookings: 1, tickets: 1 }, { id: 'en', revenue: 300, bookings: 2, tickets: 3 }]);
});

test('the revenue report groups the payments by the time of day in India', async () => {
  const at = (time) => new Date(`2026-03-10T${time}:00+05:30`);
  await sale(night, 100, at('04:59'), { tickets: 2 });
  await sale(night, 200, at('05:00'));
  await sale(paper, 400, at('21:00'));
  await sale(paper, 800, at('16:59'));
  await sale(night, 1600, at('12:00'), { payment: 'refunded', status: 'cancelled' });
  const { body } = await send('get', '/reports/revenue?from=2026-03-10&to=2026-03-10').expect(200);
  expect(body.payTimes).toEqual([
    { id: 'morning', revenue: 200, bookings: 1, tickets: 1 },
    { id: 'afternoon', revenue: 800, bookings: 1, tickets: 1 },
    { id: 'night', revenue: 500, bookings: 2, tickets: 3 },
  ]);
});
