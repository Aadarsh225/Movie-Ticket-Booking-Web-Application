import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { bookingSeats } from '../src/db/schema.js';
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
    customers: 1,
    activeMovies: 2,
    upcomingShows: 1,
  });
});

test('statistics are zero before the first sale', async () => {
  const { body } = await send('get', '/reports/stats').expect(200);
  expect(body.total).toEqual({ revenue: 0, bookings: 0, tickets: 0 });
});

test('customers are refused', async () => {
  await request(app).get('/api/admin/reports/stats').set(as('customer')).expect(403);
});
