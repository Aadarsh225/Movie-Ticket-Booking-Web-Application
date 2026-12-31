import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { bookings, bookingSeats, bookingSnacks, payments, seatAlerts, shows, snacks } from '../src/db/schema.js';
import { createEmails } from '../src/services/emails.js';
import { cancelBookingsOfCancelledShows } from '../src/services/payments.js';
import { indianDate } from '../src/time.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
const send = adminClient(app);
afterAll(() => pool.end());

let movie, screen, seat;
beforeEach(async () => {
  await reset();
  await make.user({ clerkId: 'boss', role: 'admin' });
  movie = await make.movie({ runtime: 100 });
  screen = await make.screen(await make.cinema());
  [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
});

const prices = { standard: 20000, premium: 30000, recliner: 45000 };
const START = inHours(48);
const minutesAfter = (minutes) => new Date(START.getTime() + minutes * 60_000).toISOString();
const minutesOn = (days, minutes) => new Date(START.getTime() + (days * 24 * 60 + minutes) * 60_000);
const create = (change) => send('post', '/shows', { movieId: movie.id, screenId: screen.id, startsAt: START.toISOString(), prices, ...change });
const codeOf = (response) => response.body.error.code;

test('a show ends after the running time and is offered to customers', async () => {
  const { body: show } = await create().expect(201);
  expect(show).toMatchObject({ endsAt: minutesAfter(100), prices, movie: { title: 'Night Train' }, seatCount: 1, soldSeats: 0 });
  expect((await request(app).get(`/api/movies/${movie.id}/shows`)).body.items.map((item) => item.id)).toEqual([show.id]);
});

test('shows cannot overlap, counting 15 minutes for cleaning', async () => {
  await create().expect(201);
  expect(codeOf(await create({ startsAt: minutesAfter(114) }).expect(409))).toBe('SHOW_OVERLAP');
  expect(codeOf(await create({ startsAt: minutesAfter(-114) }).expect(409))).toBe('SHOW_OVERLAP');
  await create({ startsAt: minutesAfter(115) }).expect(201);
  await create({ startsAt: minutesAfter(-115) }).expect(201);
});

test('past times, bad prices and unusable screens or movies are refused', async () => {
  expect(codeOf(await create({ startsAt: inHours(-1).toISOString() }).expect(400))).toBe('SHOW_IN_PAST');
  await create({ startsAt: '2030-01-01 10:00' }).expect(400);
  for (const bad of [0, 99.5, -100]) await create({ prices: { ...prices, premium: bad } }).expect(400);
  const noSeats = await make.screen(await make.cinema(), { name: 'Empty' });
  expect(codeOf(await create({ screenId: noSeats.id }).expect(400))).toBe('SCREEN_HAS_NO_SEATS');
  const closed = await make.screen(await make.cinema({ isActive: false }));
  expect(codeOf(await create({ screenId: closed.id }).expect(400))).toBe('SCREEN_NOT_AVAILABLE');
  expect(codeOf(await create({ screenId: movie.id }).expect(400))).toBe('SCREEN_NOT_AVAILABLE');
  const hidden = await make.movie({ isActive: false });
  expect(codeOf(await create({ movieId: hidden.id }).expect(400))).toBe('MOVIE_NOT_AVAILABLE');
});

test('with bookings, prices may change for new customers but the time may not', async () => {
  const { body: show } = await create();
  await send('patch', `/shows/${show.id}`, { startsAt: minutesAfter(30) }).expect(200);
  const { body } = await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(201);

  expect(codeOf(await send('patch', `/shows/${show.id}`, { startsAt: minutesAfter(60) }).expect(409))).toBe('SHOW_HAS_BOOKINGS');
  await send('patch', `/shows/${show.id}`, { prices: { ...prices, standard: 25000 } }).expect(200);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, body.id) })).total).toBe(20000);
  expect(codeOf(await send('delete', `/shows/${show.id}`).expect(409))).toBe('SHOW_HAS_BOOKINGS');
});

test('a booking made while the show is being changed uses the new price', async () => {
  const { body: show } = await create();
  await make.user({ clerkId: 'asha' });
  let pending;
  await db.transaction(async (tx) => {
    await tx.select().from(shows).where(eq(shows.id, show.id)).for('update');
    pending = request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).then((response) => response);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await tx.update(shows).set({ standardPrice: 99900 }).where(eq(shows.id, show.id));
  });
  const { body } = await pending;
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, body.id) })).total).toBe(99900);
});

test('a show without bookings can be deleted once', async () => {
  const { body: show } = await create();
  await send('delete', `/shows/${show.id}`).expect(200);
  await send('delete', `/shows/${show.id}`).expect(404);
});

test('the list can be narrowed by day, movie and cinema', async () => {
  const { body: show } = await create();
  const other = await make.show(await make.movie(), await make.screen(await make.cinema()), inHours(100));
  await make.show(movie, screen, inHours(-10));
  const ids = async (query) => (await send('get', `/shows?${query}`).expect(200)).body.items.map((item) => item.id);
  expect(await ids('')).toEqual([show.id, other.id]);
  expect(await ids(`date=${indianDate(START)}`)).toEqual([show.id]);
  expect(await ids(`movieId=${other.movieId}`)).toEqual([other.id]);
  expect(await ids(`cinemaId=${show.cinema.id}`)).toEqual([show.id]);
});

test('customers are refused', async () => {
  await request(app).post('/api/admin/shows').set(as('customer')).send({}).expect(403);
});

test('a day is repeated on the following days, and copies that do not fit are left out', async () => {
  const day = indianDate(START);
  const other = await make.screen(await make.cinema({ name: 'Other' }));
  await make.show(movie, screen, START);
  await make.show(movie, other, START);
  // Already in use at that time on the second day.
  await make.show(movie, screen, minutesOn(2, 30));
  const repeat = (body) => send('post', '/shows/repeat', { date: day, days: 3, ...body });

  expect((await repeat({ cinemaId: screen.cinemaId }).expect(201)).body).toEqual({ added: 2, skipped: 1 });
  expect((await repeat().expect(201)).body).toEqual({ added: 3, skipped: 3 });
  expect((await repeat().expect(201)).body).toEqual({ added: 0, skipped: 6 });
  const { body } = await send('get', `/shows?date=${indianDate(minutesOn(1, 0))}&cinemaId=${screen.cinemaId}`);
  expect(body.items).toMatchObject([{ startsAt: minutesOn(1, 0).toISOString(), endsAt: minutesOn(1, 100).toISOString(), prices, movie: { id: movie.id } }]);
});

test('closed screens, hidden films and past times are not repeated', async () => {
  const closed = await make.screen(await make.cinema(), { isActive: false });
  await make.show(movie, closed, START);
  await make.show(await make.movie({ isActive: false }), screen, START);
  expect((await send('post', '/shows/repeat', { date: indianDate(START), days: 1 }).expect(201)).body).toEqual({ added: 0, skipped: 2 });

  // Three days ago: two of the copies are in the past, the third is in one hour.
  await make.show(movie, screen, inHours(-71));
  expect((await send('post', '/shows/repeat', { date: indianDate(inHours(-71)), days: 3 }).expect(201)).body).toEqual({ added: 1, skipped: 2 });

  expect(codeOf(await send('post', '/shows/repeat', { date: '2030-01-01', days: 1 }).expect(400))).toBe('NO_SHOWS_TO_REPEAT');
  for (const days of [0, 15, 1.5]) await send('post', '/shows/repeat', { date: indianDate(START), days }).expect(400);
});

const book = async (show, customer, seatIds) => (await request(app).post('/api/bookings').set(as(customer)).send({ showId: show.id, seatIds }).expect(201)).body.id;
async function pay(id, customer) {
  const { orderId } = (await request(app).post(`/api/bookings/${id}/payment`).set(as(customer)).expect(200)).body;
  await request(app).post('/api/payments/verify').set(as(customer)).send(demoGateway.approve(orderId)).expect(200);
}

test('cancelling a show refunds paid bookings, drops unpaid ones, tells customers and frees the screen', async () => {
  const [second] = await make.seats(screen, [{ row: 'A', number: 2 }]);
  const { body: show } = await create();
  const paid = await book(show, 'asha', [seat.id]);
  await pay(paid, 'asha');
  const waiting = await book(show, 'ravi', [second.id]);

  const mailer = { send: vi.fn(async () => {}) };
  const cancel = () => adminClient(testApp({ db, mailer }))('post', `/shows/${show.id}/cancel`).expect(200);
  // The confirmation is out before the show is cancelled.
  await createEmails({ db, mailer, siteUrl: 'https://site.example' }).sendDue();
  mailer.send.mockClear();
  const answers = await Promise.all([cancel(), cancel()]);
  expect(answers[0].body).toMatchObject({ cancelledAt: expect.any(String), soldSeats: 0 });

  const own = async (id, customer) => (await request(app).get(`/api/bookings/${id}`).set(as(customer)).expect(200)).body;
  expect(await own(paid, 'asha')).toMatchObject({ status: 'cancelled', refund: 'done', showCancelled: true });
  expect(await own(waiting, 'ravi')).toMatchObject({ status: 'cancelled', refund: null });
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalled());
  expect(mailer.send).toHaveBeenCalledTimes(1);
  expect(mailer.send.mock.calls[0][0]).toMatchObject({ to: 'asha@example.com', text: expect.stringContaining('The cinema cancelled this showtime') });

  expect((await request(app).get(`/api/movies/${movie.id}/shows`)).body.items).toEqual([]);
  expect((await request(app).get('/api/movies?section=now-showing')).body.items).toEqual([]);
  await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(404);
  expect(codeOf(await send('patch', `/shows/${show.id}`, { prices }).expect(409))).toBe('SHOW_CANCELLED');
  expect(codeOf(await send('post', '/shows/repeat', { date: indianDate(START), days: 1 }).expect(400))).toBe('NO_SHOWS_TO_REPEAT');
  await create().expect(201);
});

test('a booking made or paid while the show is being cancelled never stays valid', async () => {
  const [second] = await make.seats(screen, [{ row: 'A', number: 2 }]);
  const { body: show } = await create();
  const id = await book(show, 'asha', [seat.id]);
  await Promise.all([
    send('post', `/shows/${show.id}/cancel`).expect(200),
    pay(id, 'asha').catch(() => {}),
    request(app).post('/api/bookings').set(as('ravi')).send({ showId: show.id, seatIds: [second.id] }),
  ]);
  await cancelBookingsOfCancelledShows(db, demoGateway);
  expect((await db.select().from(bookings)).filter((booking) => booking.status !== 'cancelled')).toEqual([]);
  expect((await db.select().from(payments)).filter((payment) => payment.status === 'paid')).toEqual([]);
});

test('a show that has started or does not exist cannot be cancelled', async () => {
  const started = await make.show(movie, screen, inHours(-1));
  expect(codeOf(await send('post', `/shows/${started.id}/cancel`).expect(409))).toBe('SHOW_STARTED');
  await send('post', `/shows/${movie.id}/cancel`).expect(404);
});

test('the format is seen by customers, repeated, and fixed once someone has booked', async () => {
  expect((await create({ startsAt: minutesAfter(-200) }).expect(201)).body.format).toBe('2D');
  await create({ format: '4D' }).expect(400);
  const { body: show } = await create({ format: '3D' }).expect(201);
  await send('patch', `/shows/${show.id}`, { format: 'IMAX 3D' }).expect(200);
  expect((await request(app).get(`/api/shows/${show.id}`)).body.format).toBe('IMAX 3D');

  const id = await book(show, 'asha', [seat.id]);
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha'))).body.format).toBe('IMAX 3D');
  expect(codeOf(await send('patch', `/shows/${show.id}`, { format: '2D' }).expect(409))).toBe('SHOW_HAS_BOOKINGS');
  // The form always sends the format, so an unchanged one is no obstacle to a new price.
  expect((await send('patch', `/shows/${show.id}`, { format: 'IMAX 3D', prices: { ...prices, standard: 25000 } }).expect(200)).body).toMatchObject({ format: 'IMAX 3D', prices: { standard: 25000 } });

  await send('post', '/shows/repeat', { date: indianDate(START), days: 1 }).expect(201);
  const copies = (await send('get', `/shows?date=${indianDate(minutesOn(1, 0))}`)).body.items;
  expect(copies.filter((copy) => copy.startsAt === minutesOn(1, 0).toISOString()).map((copy) => copy.format)).toEqual(['IMAX 3D']);
});

test('the day plan has every open screen and shows that run past midnight', async () => {
  const at = (time, day = 10) => new Date(`2030-01-${day}T${time}:00+05:30`);
  const late = await make.show(movie, screen, at('23:00', '09'));
  const noon = await make.show(movie, screen, at('12:00'));
  const cancelled = await make.show(movie, screen, at('16:00'), { cancelledAt: new Date() });
  await make.show(movie, screen, at('00:00', '11'));
  const cinema = await make.cinema({ name: 'Zenith' });
  const empty = await make.screen(cinema, { name: 'Empty' });
  await make.screen(cinema, { name: 'Shut', isActive: false });
  const { items } = (await send('get', '/shows/day?date=2030-01-10').expect(200)).body;
  expect(items.map((hall) => [hall.id, hall.shows.map((show) => show.id)])).toEqual([
    [screen.id, [late.id, noon.id]],
    [empty.id, []],
  ]);
  expect(JSON.stringify(items)).not.toContain(cancelled.id);
  await send('get', '/shows/day?date=tomorrow').expect(400);
});

test('a show has the language of its film unless it is dubbed, and both languages are fixed once someone has booked', async () => {
  expect((await create({ startsAt: minutesAfter(-200) }).expect(201)).body).toMatchObject({ language: 'en', subtitles: null });
  for (const bad of [{ language: 'Hindi' }, { language: null }, { subtitles: '' }]) await create(bad).expect(400);
  const { body: show } = await create({ language: 'hi', subtitles: 'en' }).expect(201);
  expect((await request(app).get(`/api/shows/${show.id}`)).body).toMatchObject({ language: 'hi', subtitles: 'en', movie: { language: 'en' } });

  const id = await book(show, 'asha', [seat.id]);
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha'))).body).toMatchObject({ language: 'hi', subtitles: 'en' });
  for (const change of [{ language: 'or' }, { subtitles: null }]) expect(codeOf(await send('patch', `/shows/${show.id}`, change).expect(409))).toBe('SHOW_HAS_BOOKINGS');
  await send('patch', `/shows/${show.id}`, { format: '2D', language: 'hi', subtitles: 'en', prices }).expect(200);

  await send('post', '/shows/repeat', { date: indianDate(START), days: 1 }).expect(201);
  const copies = (await send('get', `/shows?date=${indianDate(minutesOn(1, 0))}`)).body.items;
  expect(copies.find((copy) => copy.startsAt === minutesOn(1, 0).toISOString())).toMatchObject({ language: 'hi', subtitles: 'en' });
});

test('a note is seen before and after booking, can change at any time, and is not repeated', async () => {
  const { body: show } = await create({ note: ' Talk with the director ' }).expect(201);
  expect(show.note).toBe('Talk with the director');
  const shown = async () => (await request(app).get(`/api/shows/${show.id}`).expect(200)).body.note;
  expect(await shown()).toBe('Talk with the director');
  const { id } = (await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(201)).body;
  await send('patch', `/shows/${show.id}`, { note: 'The talk is cancelled' }).expect(200);
  expect((await request(app).get(`/api/bookings/${id}`).set(as('asha'))).body.note).toBe('The talk is cancelled');
  // Another change leaves the note alone.
  await send('patch', `/shows/${show.id}`, { prices }).expect(200);
  expect(await shown()).toBe('The talk is cancelled');
  await send('post', '/shows/repeat', { date: indianDate(START), days: 1 }).expect(201);
  expect((await db.select().from(shows)).map((item) => item.note).sort()).toEqual(['The talk is cancelled', null]);
  await send('patch', `/shows/${show.id}`, { note: '' }).expect(200);
  expect(await shown()).toBeNull();
  await create({ startsAt: minutesAfter(500), note: 'x'.repeat(101) }).expect(400);
});

test('quiet showtimes are the emptiest of the next 48 hours that can still be booked, and nearly full ones the fullest of 7 days', async () => {
  const hall = await make.screen(await make.cinema({ name: 'Galaxy' }));
  const places = await make.seats(hall, [1, 2, 3, 4, 5].map((number) => ({ row: 'A', number })));
  const at = (hours, values, place = hall) => make.show(movie, place, inHours(hours), values);
  const buy = async (show, count) => {
    const { id } = (await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: places.slice(0, count).map((place) => place.id) }).expect(201)).body;
    const { orderId } = (await request(app).post(`/api/bookings/${id}/payment`).set(as('asha')).expect(200)).body;
    await request(app).post('/api/payments/verify').set(as('asha')).send(demoGateway.approve(orderId)).expect(200);
  };
  const some = await at(3);
  await buy(some, 1);
  await buy(await at(6), 2);
  const later = await at(12);
  const sooner = await at(9);
  await at(15, { cancelledAt: new Date() });
  await at(-3);
  await at(60);
  await at(9, {}, await make.screen(await make.cinema({ name: 'Shut', isActive: false })));
  const { body } = await send('get', '/shows/quiet').expect(200);
  expect(body.items.map(({ id, soldSeats }) => [id, soldSeats])).toEqual([[sooner.id, 0], [later.id, 0], [some.id, 1]]);
  expect((await send('get', '/shows/busy').expect(200)).body.items).toEqual([]);
  const full = await at(100);
  const most = await at(50);
  const far = await at(170);
  await buy(most, 4);
  await buy(full, 5);
  await buy(far, 5);
  expect((await send('get', '/shows/busy').expect(200)).body.items.map(({ id, soldSeats }) => [id, soldSeats])).toEqual([[full.id, 5], [most.id, 4]]);
  await request(app).get('/api/admin/shows/busy').set(as('asha')).expect(403);
  await request(app).get('/api/admin/shows/quiet').set(as('asha')).expect(403);
});

test('the door list has every paid seat of one showtime, in the order of the hall', async () => {
  const show = await make.show(movie, screen, START);
  const places = await make.seats(screen, [['AA', 1], ['B', 10], ['B', 2]].map(([row, number]) => ({ row, number })));
  const buy = async (name, bought, values) => {
    const booking = await make.booking(await make.user({ name }), show, { reference: name, status: 'confirmed', confirmedAt: new Date(), ...values });
    await db.insert(bookingSeats).values(bought.map((place) => ({ bookingId: booking.id, seatId: place.id, label: `${place.row}${place.number}`, category: 'standard', price: 100 })));
  };
  await buy('Asha', [places[0], places[1]]);
  await buy('Ravi', [places[2]], { checkedInAt: new Date() });
  await buy('Meera', [seat], { status: 'cancelled' });
  const { body } = await send('get', `/shows/${show.id}/door`).expect(200);
  // Ravi has arrived with one seat.
  expect(body.show).toMatchObject({ id: show.id, movie: { title: 'Night Train' }, arrivedSeats: 1 });
  expect(body.items.map(({ label, customer, checkedInAt }) => [label, customer, Boolean(checkedInAt)])).toEqual([['B2', 'Ravi', true], ['B10', 'Asha', false], ['AA1', 'Asha', false]]);
  await send('get', '/shows/00000000-0000-4000-8000-000000000000/door').expect(404);
  await request(app).get(`/api/admin/shows/${show.id}/door`).set(as('asha')).expect(403);
});

test('a whole week is repeated on the weeks after it, each show on its own weekday', async () => {
  await make.show(movie, screen, START);
  await make.show(movie, screen, minutesOn(2, 0));
  // Already the week after, where it is in the way of the first copy.
  await make.show(movie, screen, minutesOn(7, 30));
  const repeat = (body) => send('post', '/shows/repeat', { date: indianDate(START), week: true, days: 14, ...body });
  expect((await repeat().expect(201)).body).toEqual({ added: 3, skipped: 1 });
  const starts = (await db.query.shows.findMany()).map((show) => show.startsAt.getTime()).sort((a, b) => a - b);
  expect(starts).toEqual([START, minutesOn(2, 0), minutesOn(7, 30), minutesOn(9, 0), minutesOn(14, 0), minutesOn(16, 0)].map((time) => time.getTime()));
  await repeat({ days: 8 }).expect(400);
  await repeat({ week: false, days: 15 }).expect(400);
  expect((await repeat({ date: '2020-01-01' }).expect(400)).body.error.code).toBe('NO_SHOWS_TO_REPEAT');
});

test('staff see how many customers wait for a seat in each showtime', async () => {
  const full = await make.show(movie, screen, START);
  const other = await make.show(movie, screen, minutesOn(1, 0));
  const people = [await make.user({ name: 'Asha' }), await make.user({ name: 'Ravi' })];
  await db.insert(seatAlerts).values(people.map((user) => ({ userId: user.id, showId: full.id })));
  const { body } = await send('get', '/shows').expect(200);
  expect(body.items.map(({ id, waiting }) => [id, waiting])).toEqual([[full.id, 2], [other.id, 0]]);
});

test('the prices of many shows change by a percentage in whole rupees, but not for seats that are booked', async () => {
  const day = indianDate(START);
  const { body: show } = await create();
  const other = await make.show(await make.movie({ title: 'Other' }), await make.screen(await make.cinema({ name: 'Other' })), START, { standardPrice: 10_000_000, premiumPrice: 100 });
  const cancelled = await make.show(movie, await make.screen(await make.cinema({ name: 'Third' })), START, { cancelledAt: new Date() });
  const nextDay = await make.show(movie, screen, minutesOn(1, 0));
  const { body: booked } = await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] }).expect(201);
  const change = (body) => send('post', '/shows/prices', { from: day, to: day, percent: -15, ...body });
  const pricesOf = async ({ id }) => {
    const row = await db.query.shows.findFirst({ where: eq(shows.id, id) });
    return [row.standardPrice, row.premiumPrice, row.reclinerPrice];
  };

  expect((await change({ cinemaId: screen.cinemaId }).expect(200)).body).toEqual({ changed: 1 });
  expect(await pricesOf(show)).toEqual([17000, 25500, 38300]);
  expect((await db.query.bookings.findFirst({ where: eq(bookings.id, booked.id) })).total).toBe(20000);
  // The highest and the lowest price are kept.
  await change({ movieId: other.movieId, percent: 100 }).expect(200);
  expect(await pricesOf(other)).toEqual([10_000_000, 200, 90000]);
  await change({ movieId: other.movieId, percent: -50 }).expect(200);
  await change({ movieId: other.movieId, percent: -50 }).expect(200);
  expect((await pricesOf(other))[1]).toBe(100);
  for (const untouched of [cancelled, nextDay]) expect(await pricesOf(untouched)).toEqual([20000, 30000, 45000]);

  const { body: log } = await send('get', '/activity');
  expect(log.items.at(-1)).toMatchObject({ action: 'Added a showtime' });
  expect(log.items.map((entry) => entry.subject)).toContain(`${day} to ${day}, -15%, 1 changed`);
});

test('a price change without a match, or with bad values, is refused', async () => {
  const day = indianDate(START);
  await make.show(movie, screen, inHours(-1));
  await create();
  const change = (body) => send('post', '/shows/prices', { from: day, to: day, percent: 10, ...body }).expect(400);
  expect(codeOf(await change({ from: indianDate(inHours(-24)), to: indianDate(new Date()) }))).toBe('NO_SHOWS_TO_CHANGE');
  expect(codeOf(await change({ cinemaId: movie.id }))).toBe('NO_SHOWS_TO_CHANGE');
  for (const bad of [{ percent: 0 }, { percent: 1.5 }, { percent: -51 }, { percent: 101 }, { to: '2020-01-01' }]) await change(bad);
  await request(app).post('/api/admin/shows/prices').set(as('customer')).send({}).expect(403);
});

test('a whole day at one cinema is cancelled with refunds, and nothing else', async () => {
  const day = indianDate(START);
  const { body: show } = await create();
  const second = await make.screen({ id: screen.cinemaId }, { name: 'Screen 2' });
  const [other] = await make.seats(second, [{ row: 'A', number: 1 }]);
  const alongside = await make.show(movie, second, START);
  const nextDay = await make.show(movie, screen, minutesOn(1, 0));
  const elsewhere = await make.show(movie, await make.screen(await make.cinema({ name: 'Other' })), START);
  const paid = await book(show, 'asha', [seat.id]);
  await pay(paid, 'asha');
  const waiting = await book(alongside, 'ravi', [other.id]);
  const cancelDay = (body) => send('post', '/shows/cancel-day', { date: day, cinemaId: screen.cinemaId, ...body });

  expect((await cancelDay().expect(200)).body).toEqual({ cancelled: 2, cinema: 'Regal' });
  const own = async (id, customer) => (await request(app).get(`/api/bookings/${id}`).set(as(customer)).expect(200)).body;
  expect(await own(paid, 'asha')).toMatchObject({ status: 'cancelled', refund: 'done', showCancelled: true });
  expect(await own(waiting, 'ravi')).toMatchObject({ status: 'cancelled', refund: null });
  for (const { id } of [nextDay, elsewhere]) expect((await send('get', `/shows/${id}`)).body.cancelledAt).toBeNull();
  expect((await send('get', '/activity')).body.items[0]).toMatchObject({ action: 'Cancelled a day of showtimes', subject: `Regal, ${day}, 2 cancelled` });
  expect(codeOf(await cancelDay().expect(400))).toBe('NO_SHOWS_TO_CANCEL');
});

test('shows that have begun are left alone, and customers cannot cancel a day', async () => {
  const begun = await make.show(movie, screen, inHours(-0.1));
  const body = { date: indianDate(begun.startsAt), cinemaId: screen.cinemaId };
  expect(codeOf(await send('post', '/shows/cancel-day', body).expect(400))).toBe('NO_SHOWS_TO_CANCEL');
  await send('post', '/shows/cancel-day', { date: body.date }).expect(400);
  await request(app).post('/api/admin/shows/cancel-day').set(as('customer')).send(body).expect(403);
});

test('the door list adds up the snacks that are still to be handed over', async () => {
  const show = await make.show(movie, screen, START);
  const other = await make.show(movie, screen, minutesOn(1, 0));
  const menu = await db.insert(snacks).values(['Cola', 'Popcorn'].map((name) => ({ name, price: 9000 }))).returning();
  const order = async (name, at, values, amounts) => {
    const booking = await make.booking(await make.user({ name }), at, { reference: name, status: 'confirmed', confirmedAt: new Date(), ...values });
    await db.insert(bookingSnacks).values(amounts.map((quantity, index) => ({ bookingId: booking.id, snackId: menu[index].id, name: menu[index].name, price: 9000, quantity })));
  };
  await order('Asha', show, {}, [1, 2]);
  await order('Ravi', show, {}, [1, 3]);
  await order('Meera', show, { snacksGivenAt: new Date() }, [9]);
  await order('Kiran', show, { status: 'cancelled' }, [9]);
  await order('Dev', other, {}, [9]);
  const { body } = await send('get', `/shows/${show.id}/door`).expect(200);
  expect(body.snacks).toEqual([{ name: 'Popcorn', quantity: 5 }, { name: 'Cola', quantity: 2 }]);
});

test('the door list leads to the booking of a seat, which can be checked in', async () => {
  const show = await make.show(movie, screen, inHours(1));
  const booking = await make.booking(await make.user(), show, { status: 'confirmed', confirmedAt: new Date() });
  await db.insert(bookingSeats).values({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 100 });
  const listed = async () => (await send('get', `/shows/${show.id}/door`).expect(200)).body.items[0];
  expect(await listed()).toMatchObject({ bookingId: booking.id, checkedInAt: null });
  await send('post', `/bookings/${booking.id}/check-in`).expect(200);
  expect((await listed()).checkedInAt).toEqual(expect.any(String));
});

test('the showtimes are downloaded with the filters of the list', async () => {
  const other = await make.screen(await make.cinema({ name: 'Galaxy' }));
  const at = (time) => new Date(`2099-01-10T${time}:00+05:30`);
  await make.show(movie, screen, at('18:30'), { language: 'hi', subtitles: 'en', note: '=1+1', cancelledAt: at('10:00') });
  await make.show(movie, other, at('09:00'));
  await make.show(movie, screen, inHours(-30));
  const download = async (query = '') => (await send('get', `/shows/export${query}`).expect(200)).text.trimEnd().split('\r\n');
  const [header, ...rows] = await download();
  expect(header).toBe('Starts,Ends,Movie,Cinema,City,Screen,Format,Language,Subtitles,Note,Standard (INR),Premium (INR),Recliner (INR),Seats,Sold,Cancelled at');
  // Shows that are over are left out, as in the list.
  expect(rows.map((row) => row.slice(0, 16))).toEqual(['2099-01-10 09:00', '2099-01-10 18:30']);
  expect(rows[1]).toMatch(/^2099-01-10 18:30,[^,]+,Night Train,.*,Hindi,English,'=1\+1,.*,1,0,2099-01-10 10:00$/);
  expect(await download(`?date=2099-01-10&cinemaId=${other.cinemaId}`)).toEqual([header, rows[0]]);
  expect(await download('?date=2099-01-11')).toEqual([header]);
  await send('get', '/shows/export?page=2').expect(400);
  await make.user({ clerkId: 'ravi' });
  await request(app).get('/api/admin/shows/export').set(as('ravi')).expect(403);
});

test('the showtimes are narrowed to a format, also in the spreadsheet', async () => {
  await make.show(movie, screen, inHours(30), { format: 'IMAX 3D' });
  await make.show(movie, screen, inHours(40));
  const { body } = await send('get', '/shows?format=IMAX%203D').expect(200);
  expect([body.total, body.items[0].format]).toEqual([1, 'IMAX 3D']);
  expect((await send('get', '/shows/export?format=IMAX%203D').expect(200)).text.trimEnd().split('\r\n')).toHaveLength(2);
  await send('get', '/shows?format=4D').expect(400);
});
