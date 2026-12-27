import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { seatAlerts } from '../src/db/schema.js';
import { createEmails } from '../src/services/emails.js';
import { holdSeats, releaseSeats } from '../src/services/seats.js';
import { factories, inHours } from './factories.js';
import { adminClient, as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());

let show, ticket, mailer, emails;
beforeEach(async () => {
  await reset();
  const screen = await make.screen(await make.cinema());
  const [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  show = await make.show(await make.movie(), screen, inHours(30));
  ticket = await make.booking(await make.user(), show, { status: 'confirmed', confirmedAt: new Date(), confirmationSentAt: new Date() });
  await holdSeats(db, { showId: show.id, seatIds: [seat.id], bookingId: ticket.id, heldUntil: null });
  mailer = { send: vi.fn(async () => {}) };
  emails = createEmails({ db, mailer, siteUrl: 'https://site.example' });
});

const alert = (method, who = 'ravi', id = show.id) => request(app)[method](`/api/shows/${id}/alert`).set(as(who));

test('everyone who waits is told once when a seat is free', async () => {
  await alert('put').expect(200, { saved: true });
  await alert('put').expect(200);
  await alert('put', 'meera').expect(200);
  expect((await alert('get')).body).toEqual({ saved: true });
  expect((await alert('get', 'asha')).body).toEqual({ saved: false });
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();

  await releaseSeats(db, ticket.id);
  await Promise.all([emails.sendDue(), emails.sendDue()]);
  await emails.sendDue();
  expect(mailer.send.mock.calls.map(([mail]) => mail.to).sort()).toEqual(['meera@example.com', 'ravi@example.com']);
  const [[mail]] = mailer.send.mock.calls;
  expect(mail.subject).toBe('Seats are free: Night Train');
  expect(mail.text).toContain('Free seats: 1');
  expect(mail.text).toContain(`https://site.example/shows/${show.id}`);
  expect((await alert('get')).body).toEqual({ saved: false });
});

test('a show with free seats needs no alert, and an alert can be taken back', async () => {
  await alert('put').expect(200);
  await alert('delete').expect(200, { saved: false });
  await releaseSeats(db, ticket.id);
  expect((await alert('put').expect(409)).body.error.code).toBe('SEATS_FREE');
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
  await request(app).put(`/api/shows/${show.id}/alert`).expect(401);
});

test('a cancelled show sends nothing', async () => {
  await alert('put').expect(200);
  await make.user({ clerkId: 'boss', role: 'admin' });
  await adminClient(app)('post', `/shows/${show.id}/cancel`).expect(200);
  await emails.sendDue();
  expect(mailer.send).not.toHaveBeenCalled();
  await alert('put', 'meera').expect(404);
});

test('an email that fails is tried again', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await alert('put').expect(200);
  await releaseSeats(db, ticket.id);
  mailer.send.mockRejectedValueOnce(new Error('mail server is down'));
  expect(await emails.sendDue()).toBe(1);
  expect(await db.$count(seatAlerts)).toBe(1);
  expect(await emails.sendDue()).toBe(0);
  expect(mailer.send).toHaveBeenCalledTimes(2);
  log.mockRestore();
});
