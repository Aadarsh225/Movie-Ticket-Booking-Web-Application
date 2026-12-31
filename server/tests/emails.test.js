import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { bookings, movies, reviews, users } from '../src/db/schema.js';
import { createEmails } from '../src/services/emails.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
afterAll(() => pool.end());

let show, seat, asha, mailer, emails;
beforeEach(async () => {
  await reset();
  const screen = await make.screen(await make.cinema());
  [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  show = await make.show(await make.movie(), screen, inHours(30));
  asha = await make.user({ clerkId: 'asha', name: 'Asha Rao', email: 'asha@example.com' });
  mailer = { send: vi.fn(async () => {}) };
  emails = createEmails({ db, mailer, siteUrl: 'https://site.example' });
});

const paid = (values) => make.booking(asha, show, { status: 'confirmed', confirmedAt: new Date(), ...values });
const reload = (booking) => db.query.bookings.findFirst({ where: eq(bookings.id, booking.id) });
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

async function payOnline(app) {
  const post = (path, body) => request(app).post(`/api${path}`).set(as('asha')).send(body);
  const { id } = (await post('/bookings', { showId: show.id, seatIds: [seat.id] }).expect(201)).body;
  const { orderId } = (await post(`/bookings/${id}/payment`).expect(200)).body;
  return { id, orderId, verify: () => post('/payments/verify', demoGateway.approve(orderId)) };
}

test('paying sends one confirmation, however often the payment is reported', async () => {
  const app = testApp({ db, mailer });
  const { id, orderId, verify } = await payOnline(app);
  expect(mailer.send).not.toHaveBeenCalled();
  const { body } = await verify().expect(200);
  // Internal bookkeeping is not published.
  expect(Object.keys(body).filter((key) => key.endsWith('SentAt'))).toEqual([]);
  const event = demoGateway.signEvent({ type: 'payment.approved', orderId, paymentId: demoGateway.approve(orderId).paymentId });
  await request(app).post('/api/webhooks/payments').set('Content-Type', 'application/json').set('X-Payment-Signature', event.signature).send(event.body).expect(200);
  await verify().expect(200);
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalled());
  await Promise.all([1, 2, 3, 4, 5].map(() => emails.sendDue()));
  expect(mailer.send).toHaveBeenCalledTimes(1);
  const sent = mailer.send.mock.calls[0][0];
  expect(sent).toMatchObject({ to: 'asha@example.com', subject: 'Your tickets for Night Train' });
  expect(sent.text).toContain(`http://localhost:5173/bookings/${id}`);
  expect(sent.text).toContain('Seat: A1');
});

test('a mail failure never affects the booking and is tried again', async () => {
  const log = quiet();
  mailer.send.mockRejectedValueOnce(new Error('mail server is down'));
  const { id, verify } = await payOnline(testApp({ db, mailer }));
  expect((await verify().expect(200)).body.status).toBe('confirmed');
  await vi.waitFor(async () => expect([mailer.send.mock.calls.length, (await reload({ id })).confirmationSentAt]).toEqual([1, null]));
  expect(await emails.sendDue()).toBe(0);
  expect(mailer.send).toHaveBeenCalledTimes(2);
  expect((await reload({ id })).confirmationSentAt).toBeInstanceOf(Date);
  log.mockRestore();
});

test('one bad address does not stop the others and is not tried forever', async () => {
  const log = quiet();
  await paid();
  await paid();
  mailer.send.mockRejectedValueOnce(Object.assign(new Error('no such user'), { code: 'EENVELOPE', responseCode: 550 }));
  expect(await emails.sendDue()).toBe(0);
  expect(await emails.sendDue()).toBe(0);
  expect(mailer.send).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

test('unpaid, cancelled, old and past bookings get no confirmation', async () => {
  await make.booking(asha, show);
  await paid({ status: 'cancelled' });
  await paid({ confirmedAt: inHours(-25) });
  await paid({ startsAt: inHours(-1) });
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
  expect(await createEmails({ db, mailer: null }).sendDue()).toBe(0);
});

test('a reminder is sent once, 3 hours before the show, and only for tickets still in use', async () => {
  const soon = { confirmedAt: inHours(-30), startsAt: inHours(2.9) };
  const due = await paid(soon);
  await paid({ ...soon, startsAt: inHours(3.1) });
  await paid({ ...soon, startsAt: inHours(-0.1) });
  await paid({ ...soon, status: 'cancelled' });
  await paid({ ...soon, checkedInAt: new Date() });
  // Bought for a show that begins soon: the confirmation is reminder enough.
  await paid({ confirmedAt: new Date(), confirmationSentAt: new Date(), startsAt: inHours(2) });
  await Promise.all([1, 2, 3].map(() => emails.sendDue()));
  await emails.sendDue();
  expect(mailer.send).toHaveBeenCalledTimes(1);
  const sent = mailer.send.mock.calls[0][0];
  expect(sent).toMatchObject({ to: 'asha@example.com', subject: expect.stringMatching(/^Reminder: Night Train starts at \d/) });
  expect(sent.text).toContain(`/bookings/${due.id}`);
});

test('cancelling a paid booking sends one notice with the refund, whoever cancels', async () => {
  await make.user({ clerkId: 'boss', role: 'admin' });
  const app = testApp({ db, mailer });
  const { id, verify } = await payOnline(app);
  await verify().expect(200);
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(1));
  const { body } = await adminClient(app)('post', `/bookings/${id}/cancel`).expect(200);
  expect(Object.keys(body).filter((key) => key.endsWith('SentAt'))).toEqual([]);
  // Cancelling again only repeats the answer.
  await request(app).post(`/api/bookings/${id}/cancel`).set(as('asha')).expect(200);
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(2));
  await Promise.all([1, 2, 3].map(() => emails.sendDue()));
  expect(mailer.send).toHaveBeenCalledTimes(2);
  const sent = mailer.send.mock.calls[1][0];
  expect(sent).toMatchObject({ to: 'asha@example.com', subject: 'Cancelled: Night Train' });
  expect(sent.text).toContain('Refund: ₹200');
  expect(sent.text).toContain(`Open your booking: http://localhost:5173/bookings/${id}`);
});

test('letting go of unpaid seats sends nothing', async () => {
  const app = testApp({ db, mailer });
  const { id } = await payOnline(app);
  await request(app).post(`/api/bookings/${id}/cancel`).set(as('asha')).expect(200);
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
});

const save = (app, movie, customer = 'asha') => request(app).put(`/api/watchlist/${movie.id}`).set(as(customer)).expect(200);

test('the first showtime of a saved film is announced once to everyone waiting for it', async () => {
  await make.user({ clerkId: 'boss', role: 'admin' });
  await make.user({ clerkId: 'ravi', name: 'Ravi', email: 'ravi@example.com' });
  const app = testApp({ db, mailer });
  const film = await make.movie({ title: 'Paper Moons' });
  await save(app, film);
  await save(app, film, 'ravi');
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();

  const add = (hours) => adminClient(app)('post', '/shows', { movieId: film.id, screenId: show.screenId, startsAt: inHours(hours).toISOString(), prices: { standard: 20000, premium: 30000, recliner: 45000 } }).expect(201);
  await add(50);
  await vi.waitFor(() => expect(mailer.send).toHaveBeenCalledTimes(2));
  await add(60);
  await Promise.all([1, 2, 3].map(() => emails.sendDue()));
  expect(mailer.send.mock.calls.map(([message]) => message.to).sort()).toEqual(['asha@example.com', 'ravi@example.com']);
  const [message] = mailer.send.mock.calls[0];
  expect(message.subject).toBe('Booking is open: Paper Moons');
  expect(message.text).toContain('Showing in: Bhubaneswar');
  expect(message.text).toContain(`Choose a showtime: http://localhost:5173/movies/${film.id}`);
});

test('films that were already open, removed from the list or hidden are not announced', async () => {
  const app = testApp({ db });
  await save(app, { id: show.movieId });
  const removed = await make.movie({ title: 'Removed' });
  const hidden = await make.movie({ title: 'Hidden' });
  for (const film of [removed, hidden]) await save(app, film);
  await request(app).delete(`/api/watchlist/${removed.id}`).set(as('asha')).expect(200);
  await db.update(movies).set({ isActive: false }).where(eq(movies.id, hidden.id));
  const screen = await make.screen(await make.cinema());
  await make.show(removed, screen, inHours(10));
  await make.show(hidden, screen, inHours(20));
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
});

test('an announcement that fails is tried again', async () => {
  const log = quiet();
  const film = await make.movie({ title: 'Paper Moons' });
  await save(testApp({ db }), film);
  await make.show(film, await make.screen(await make.cinema()), inHours(10));
  mailer.send.mockRejectedValueOnce(new Error('mail server is down'));
  expect(await emails.sendDue()).toBe(1);
  expect(await emails.sendDue()).toBe(0);
  expect(await emails.sendDue()).toBe(0);
  expect(mailer.send).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

test('a review is asked for once for each film, the day after the show', async () => {
  const seen = { confirmedAt: inHours(-90), startsAt: inHours(-24) };
  await paid(seen);
  // A second visit to the same film, one too recent, one too long ago and one that was cancelled.
  await paid({ ...seen, startsAt: inHours(-50) });
  const other = await make.show(await make.movie({ title: 'Paper Moons' }), await make.screen(await make.cinema()), inHours(40));
  await make.booking(asha, other, { ...seen, status: 'confirmed', startsAt: inHours(-19) });
  await make.booking(asha, other, { ...seen, status: 'confirmed', startsAt: inHours(-73) });
  await make.booking(asha, other, { ...seen, status: 'cancelled' });
  await Promise.all([1, 2, 3].map(() => emails.sendDue()));
  await emails.sendDue();
  expect(mailer.send).toHaveBeenCalledTimes(1);
  const [[sent]] = mailer.send.mock.calls;
  expect(sent).toMatchObject({ to: 'asha@example.com', subject: 'How was Night Train?' });
  expect(sent.text).toContain(`Rate the film: https://site.example/movies/${show.movieId}#reviews`);
});

test('nobody is asked about a film they have reviewed or that is hidden', async () => {
  const seen = { confirmedAt: inHours(-90), startsAt: inHours(-24) };
  await paid(seen);
  await db.insert(reviews).values({ movieId: show.movieId, userId: asha.id, rating: 4 });
  await emails.sendDue();
  await db.delete(reviews);
  await db.update(movies).set({ isActive: false });
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
});

test('customers who turned reminders and review requests off get neither, but still their tickets', async () => {
  await db.update(users).set({ wantsReminders: false, wantsReviewRequests: false }).where(eq(users.id, asha.id));
  const upcoming = await paid({ startsAt: inHours(2), confirmedAt: inHours(-10), confirmationSentAt: new Date() });
  await paid({ confirmedAt: inHours(-90), startsAt: inHours(-24) });
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
  await paid();
  await emails.sendDue();
  expect(mailer.send.mock.calls.map(([mail]) => mail.subject)).toEqual(['Your tickets for Night Train']);
  expect(mailer.send.mock.calls[0][0].text).not.toContain('/profile');

  await db.update(users).set({ wantsReminders: true, wantsReviewRequests: true }).where(eq(users.id, asha.id));
  await emails.sendDue();
  expect((await reload(upcoming)).reminderSentAt).toBeInstanceOf(Date);
  const later = mailer.send.mock.calls.slice(1).map(([mail]) => mail);
  expect(later).toHaveLength(2);
  for (const mail of later) {
    expect(mail.text).toContain('Choose which emails you get: https://site.example/profile');
    expect(mail.html).toContain('href="https://site.example/profile"');
  }
});

test('a customer has the ticket sent again, as often as the limit allows', async () => {
  const { id } = await paid({ confirmationSentAt: new Date() });
  const again = (app, booking = id, customer = 'asha') => request(app).post(`/api/bookings/${booking}/email`).set(as(customer));
  const app = testApp({ db, mailer });
  expect((await again(app).expect(200)).body).toEqual({ sentTo: 'asha@example.com' });
  expect(mailer.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'asha@example.com', subject: 'Your tickets for Night Train' }));
  await again(app, id, 'ravi').expect(404);
  await again(app).expect(200);
  expect((await again(app).expect(429)).body.error.message).toMatch(/spam folder/);
  expect(mailer.send).toHaveBeenCalledTimes(2);
});

test('there is no ticket to send without a paid, upcoming booking, and a failure is reported', async () => {
  const send = async (values, options = { mailer }) => {
    const { id } = await paid(values);
    const { status, body } = await request(testApp({ db, ...options })).post(`/api/bookings/${id}/email`).set(as('asha'));
    return [status, body.error.code];
  };
  expect(await send({ status: 'pending', confirmedAt: null })).toEqual([409, 'NO_TICKET']);
  expect(await send({ status: 'cancelled' })).toEqual([409, 'NO_TICKET']);
  expect(await send({ startsAt: inHours(-1) })).toEqual([409, 'NO_TICKET']);
  expect(await send({}, {})).toEqual([503, 'EMAIL_NOT_SENT']);
  const log = quiet();
  mailer.send.mockRejectedValueOnce(new Error('mail server is down'));
  expect(await send({})).toEqual([502, 'EMAIL_NOT_SENT']);
  log.mockRestore();
});

test('customers who turned news of their watchlist off get none until they want it again', async () => {
  await make.user({ clerkId: 'ravi', name: 'Ravi', email: 'ravi@example.com' });
  const app = testApp({ db, mailer });
  const film = await make.movie({ title: 'Paper Moons' });
  await save(app, film);
  await save(app, film, 'ravi');
  const choose = (wantsOpenings) => request(app).patch('/api/me').set(as('asha')).send({ wantsOpenings }).expect(200);
  expect((await choose(false)).body.wantsOpenings).toBe(false);
  await make.show(film, await make.screen(await make.cinema()), inHours(50));
  await emails.sendDue();
  expect(mailer.send.mock.calls.map(([mail]) => mail.to)).toEqual(['ravi@example.com']);
  expect(mailer.send.mock.calls[0][0].text).toContain('Choose which emails you get: https://site.example/profile');
  await choose(true);
  await emails.sendDue();
  await emails.sendDue();
  expect(mailer.send.mock.calls.map(([mail]) => mail.to)).toEqual(['ravi@example.com', 'asha@example.com']);
});
