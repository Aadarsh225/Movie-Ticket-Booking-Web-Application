import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { bookings } from '../src/db/schema.js';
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
