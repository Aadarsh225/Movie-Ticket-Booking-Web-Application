import request from 'supertest';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeEach, expect, test } from 'vitest';
import * as schema from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { as, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());
beforeEach(reset);

const { activity, bookingSeats, messages, reviewReports, reviews, reviewVotes, seatAlerts, watchlist } = schema;

// The same kinds of things for each person, with their name in every text.
async function live(name, { show, movie, seat }) {
  const user = await make.user({ clerkId: name, name, email: `${name}@example.com` });
  const booking = await make.booking(user, show, { reference: `REF-${name}`, status: 'confirmed', confirmedAt: new Date(), total: 30050 });
  await db.insert(bookingSeats).values({ bookingId: booking.id, seatId: seat.id, label: 'A1', category: 'standard', price: 30050 });
  await make.payment(booking);
  const [review] = await db.insert(reviews).values({ movieId: movie.id, userId: user.id, rating: 4, text: `Review by ${name}` }).returning();
  await db.insert(messages).values({ userId: user.id, text: `Message by ${name}` });
  await db.insert(watchlist).values({ userId: user.id, movieId: movie.id });
  await db.insert(seatAlerts).values({ userId: user.id, showId: show.id });
  await db.insert(activity).values({ userId: user.id, action: `Action by ${name}` });
  return { user, review };
}

test('the download has everything about the customer and nothing about anyone else', async () => {
  const movie = await make.movie();
  const screen = await make.screen(await make.cinema());
  const [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  const show = await make.show(movie, screen, inHours(5));
  const asha = await live('asha', { show, movie, seat });
  const ravi = await live('ravi', { show, movie, seat });
  for (const [who, about] of [[asha, ravi], [ravi, asha]]) {
    await db.insert(reviewVotes).values({ userId: who.user.id, reviewId: about.review.id });
    await db.insert(reviewReports).values({ userId: who.user.id, reviewId: about.review.id, reason: 'other' });
  }

  const { body, text } = await request(app).get('/api/me/data').set(as('asha')).expect(200);
  expect(body).toMatchObject({
    profile: { name: 'asha', email: 'asha@example.com', role: 'user' },
    bookings: [{ reference: 'REF-asha', status: 'confirmed', totalInRupees: 300.5, seats: [{ label: 'A1', priceInRupees: 300.5 }], payments: [{ amountInRupees: 300.5, status: 'paid' }] }],
    reviews: [{ movie: 'Night Train', rating: 4, text: 'Review by asha' }],
    helpfulVotes: [{ reviewOf: 'Night Train' }],
    reportedReviews: [{ reviewOf: 'Night Train', reason: 'other' }],
    messages: [{ text: 'Message by asha', answer: null }],
    watchlist: [{ movie: 'Night Train' }],
    seatAlerts: [{ movie: 'Night Train' }],
    changesAsAdministrator: [{ action: 'Action by asha' }],
  });
  for (const list of Object.values(body).filter(Array.isArray)) expect(list).toHaveLength(1);
  expect(text).not.toContain('ravi');
  await request(app).get('/api/me/data').expect(401);
});

test('no table about customers is forgotten', () => {
  const tables = Object.values(schema)
    .filter((item) => item instanceof PgTable)
    .map(getTableConfig);
  const aboutCustomers = tables.filter(({ columns }) => columns.some((column) => column.name === 'userId')).map(({ name }) => name);
  // Add a new table to services/my-data.js before adding it here.
  expect(aboutCustomers.sort()).toEqual(['activity', 'bookings', 'messages', 'review_reports', 'review_votes', 'reviews', 'seat_alerts', 'watchlist']);
});
