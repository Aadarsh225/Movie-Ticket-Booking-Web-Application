import { randomUUID } from 'node:crypto';
import { bookings, cinemas, movies, payments, screens, seats, shows, users } from '../src/db/schema.js';

const MINUTE = 60_000;
export const inHours = (hours) => new Date(Date.now() + hours * 60 * MINUTE);

export function factories(db) {
  async function insert(table, values) {
    const [row] = await db.insert(table).values(values).returning();
    return row;
  }

  return {
    user: (values) => insert(users, { clerkId: randomUUID(), name: 'Asha', email: 'asha@example.com', ...values }),
    movie: (values) => insert(movies, { title: 'Night Train', runtime: 120, language: 'en', releaseDate: '2026-01-01', ...values }),
    cinema: (values) => insert(cinemas, { name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road', ...values }),
    screen: (cinema, values) => insert(screens, { cinemaId: cinema.id, name: 'Screen 1', ...values }),
    seats: (screen, list) => db.insert(seats).values(list.map((seat) => ({ screenId: screen.id, ...seat }))).returning(),
    show: (movie, screen, startsAt = inHours(5), values) =>
      insert(shows, {
        movieId: movie.id,
        screenId: screen.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 120 * MINUTE),
        screenFreeAt: new Date(startsAt.getTime() + 135 * MINUTE),
        standardPrice: 20000,
        premiumPrice: 30000,
        reclinerPrice: 45000,
        language: movie.language,
        ...values,
      }),
    booking: (user, show, values) =>
      insert(bookings, {
        reference: randomUUID(),
        userId: user.id,
        showId: show.id,
        total: 20000,
        expiresAt: inHours(1),
        movieTitle: 'Night Train',
        cinemaName: 'Regal',
        cinemaAddress: '1 Main Road',
        screenName: 'Screen 1',
        startsAt: show.startsAt,
        ...values,
      }),
    payment: (booking, values) =>
      insert(payments, { bookingId: booking.id, orderId: randomUUID(), paymentId: randomUUID(), amount: booking.total, status: 'paid', ...values }),
  };
}
