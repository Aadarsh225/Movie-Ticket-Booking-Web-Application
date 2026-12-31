import { asc, eq } from 'drizzle-orm';
import { activity, bookings, messages, movies, reviewReports, reviews, reviewVotes, seatAlerts, shows, watchlist } from '../db/schema.js';

const rupees = (paise) => paise / 100;

const bookingParts = {
  columns: { userId: false, showId: false, promoCodeId: false, id: false },
  with: {
    show: { columns: { format: true, language: true, subtitles: true } },
    promo: { columns: { code: true } },
    seats: { columns: { label: true, category: true, price: true } },
    snacks: { columns: { name: true, price: true, quantity: true } },
    payments: { columns: { amount: true, status: true, createdAt: true, refundRequestedAt: true } },
  },
};

const inRupees = ({ price, ...rest }) => ({ ...rest, priceInRupees: rupees(price) });

const readableBooking = ({ total, discount, promo, show, seats, snacks, payments, ...booking }) => ({
  ...booking,
  ...show,
  promoCode: promo?.code ?? null,
  discountInRupees: rupees(discount),
  totalInRupees: rupees(total),
  seats: seats.map(inRupees),
  snacks: snacks.map(inRupees),
  payments: payments.map(({ amount, ...payment }) => ({ ...payment, amountInRupees: rupees(amount) })),
});

// Everything our database has about one person. A new table about customers belongs here too.
export async function collectData(db, user) {
  const { name, email, imageUrl, role, wantsReminders, wantsReviewRequests, wantsOpenings, blockedAt, staffNote, createdAt } = user;
  const [ownBookings, ownReviews, helpfulVotes, reports, ownMessages, saved, alerts, changes] = await Promise.all([
    db.query.bookings.findMany({ where: eq(bookings.userId, user.id), ...bookingParts, orderBy: asc(bookings.createdAt) }),
    db.select({ movie: movies.title, rating: reviews.rating, text: reviews.text, spoiler: reviews.spoiler, reply: reviews.reply, createdAt: reviews.createdAt, updatedAt: reviews.updatedAt }).from(reviews).innerJoin(movies, eq(movies.id, reviews.movieId)).where(eq(reviews.userId, user.id)).orderBy(asc(reviews.createdAt)),
    db.select({ reviewOf: movies.title, createdAt: reviewVotes.createdAt }).from(reviewVotes).innerJoin(reviews, eq(reviews.id, reviewVotes.reviewId)).innerJoin(movies, eq(movies.id, reviews.movieId)).where(eq(reviewVotes.userId, user.id)).orderBy(asc(reviewVotes.createdAt)),
    db.select({ reviewOf: movies.title, reason: reviewReports.reason, createdAt: reviewReports.createdAt }).from(reviewReports).innerJoin(reviews, eq(reviews.id, reviewReports.reviewId)).innerJoin(movies, eq(movies.id, reviews.movieId)).where(eq(reviewReports.userId, user.id)).orderBy(asc(reviewReports.createdAt)),
    db.select({ topic: messages.topic, text: messages.text, createdAt: messages.createdAt, answer: messages.answer, answeredAt: messages.answeredAt }).from(messages).where(eq(messages.userId, user.id)).orderBy(asc(messages.createdAt)),
    db.select({ movie: movies.title, createdAt: watchlist.createdAt }).from(watchlist).innerJoin(movies, eq(movies.id, watchlist.movieId)).where(eq(watchlist.userId, user.id)).orderBy(asc(watchlist.createdAt)),
    db.select({ movie: movies.title, startsAt: shows.startsAt, createdAt: seatAlerts.createdAt }).from(seatAlerts).innerJoin(shows, eq(shows.id, seatAlerts.showId)).innerJoin(movies, eq(movies.id, shows.movieId)).where(eq(seatAlerts.userId, user.id)).orderBy(asc(seatAlerts.createdAt)),
    db.select({ action: activity.action, subject: activity.subject, createdAt: activity.createdAt }).from(activity).where(eq(activity.userId, user.id)).orderBy(asc(activity.createdAt)),
  ]);
  return {
    profile: { name, email, imageUrl, role, wantsReminders, wantsReviewRequests, wantsOpenings, blockedAt, staffNote, createdAt },
    bookings: ownBookings.map(readableBooking),
    reviews: ownReviews,
    helpfulVotes,
    reportedReviews: reports,
    messages: ownMessages,
    watchlist: saved,
    seatAlerts: alerts,
    // Only administrators have any.
    changesAsAdministrator: changes,
  };
}
