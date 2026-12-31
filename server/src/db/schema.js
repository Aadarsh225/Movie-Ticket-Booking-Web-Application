import { relations, sql } from 'drizzle-orm';
import { boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const id = () => uuid().primaryKey().defaultRandom();
const instant = () => timestamp({ withTimezone: true });
const timestamps = {
  createdAt: instant().notNull().defaultNow(),
  updatedAt: instant()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const userRole = pgEnum('user_role', ['user', 'admin']);
// The marks of the Indian film board. A plain UA is from before 2024, when the ages were added.
export const certificate = pgEnum('certificate', ['U', 'UA', 'UA 7+', 'UA 13+', 'UA 16+', 'A']);
export const seatCategory = pgEnum('seat_category', ['standard', 'premium', 'recliner']);

export const facility = pgEnum('facility', ['parking', 'lift', 'wheelchair', 'hearing_loop', 'food_court']);

export const users = pgTable('users', {
  id: id(),
  clerkId: text().notNull().unique(),
  name: text().notNull(),
  email: text().notNull(),
  imageUrl: text(),
  role: userRole().notNull().default('user'),
  // Emails the customer can do without. Those about a payment, a ticket or something they asked for are always sent.
  wantsReminders: boolean().notNull().default(true),
  wantsReviewRequests: boolean().notNull().default(true),
  // About films on the watchlist. The news waits, so it still arrives if they turn it on again.
  wantsOpenings: boolean().notNull().default(true),
  // Set while the customer may not book, review or vote. Never for an administrator.
  blockedAt: instant(),
  // Written by administrators about the customer, who gets it only with the download of their own data.
  staffNote: text(),
  ...timestamps,
});

export const movies = pgTable(
  'movies',
  {
    id: id(),
    tmdbId: integer().unique(),
    title: text().notNull(),
    overview: text().notNull().default(''),
    genres: text().array().notNull().default([]),
    runtime: integer().notNull(),
    language: text().notNull(),
    releaseDate: date({ mode: 'string' }).notNull(),
    rating: doublePrecision(),
    // Null until it is known.
    certificate: certificate(),
    popularity: doublePrecision().notNull().default(0),
    // [{ name, character, imageUrl }]
    cast: jsonb().notNull().default([]),
    posterUrl: text(),
    backdropUrl: text(),
    trailerUrl: text(),
    isFeatured: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [
    index().on(table.releaseDate),
    check('movies_runtime_positive', sql`${table.runtime} > 0`),
    check('movies_rating_range', sql`${table.rating} between 0 and 10`),
  ],
);

export const cinemas = pgTable(
  'cinemas',
  {
    id: id(),
    name: text().notNull(),
    city: text().notNull(),
    address: text().notNull(),
    facilities: facility().array().notNull().default([]),
    phone: text(),
    // Something visitors should know now, such as a closed car park.
    notice: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [index().on(table.city)],
);

export const screens = pgTable(
  'screens',
  {
    id: id(),
    cinemaId: uuid()
      .notNull()
      .references(() => cinemas.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [unique().on(table.cinemaId, table.name)],
);

export const seats = pgTable(
  'seats',
  {
    id: id(),
    screenId: uuid()
      .notNull()
      .references(() => screens.id, { onDelete: 'cascade' }),
    row: text().notNull(),
    number: integer().notNull(),
    category: seatCategory().notNull().default('standard'),
    // A broken seat stays in the plan, but nobody can book it.
    outOfOrder: boolean().notNull().default(false),
    // Room for a wheelchair instead of a fixed seat. Anyone can book it, but the site never suggests it.
    wheelchair: boolean().notNull().default(false),
    ...timestamps,
  },
  (table) => [
    unique().on(table.screenId, table.row, table.number),
    check('seats_row_format', sql`${table.row} ~ '^[A-Z]{1,2}$'`),
    check('seats_number_positive', sql`${table.number} > 0`),
  ],
);

export const showFormat = pgEnum('show_format', ['2D', '3D', 'IMAX 2D', 'IMAX 3D']);
export const bookingStatus = pgEnum('booking_status', ['pending', 'confirmed', 'cancelled', 'expired']);
export const paymentStatus = pgEnum('payment_status', ['pending', 'paid', 'failed', 'refunded']);

// All money columns are whole paise.
// A migration also adds shows_no_overlap, which Drizzle cannot express here.
export const shows = pgTable(
  'shows',
  {
    id: id(),
    movieId: uuid()
      .notNull()
      .references(() => movies.id, { onDelete: 'restrict' }),
    screenId: uuid()
      .notNull()
      .references(() => screens.id, { onDelete: 'restrict' }),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    // End of the show plus cleaning time; the next show may start here.
    screenFreeAt: instant().notNull(),
    format: showFormat().notNull().default('2D'),
    // Codes such as hi. The language can differ from the film's own when it is dubbed; null means no subtitles.
    language: text().notNull(),
    subtitles: text(),
    // Something customers should know about this showtime, such as a talk after the film.
    note: text(),
    standardPrice: integer().notNull(),
    premiumPrice: integer().notNull(),
    reclinerPrice: integer().notNull(),
    // A cancelled show stays for the history of its bookings and no longer blocks the screen.
    cancelledAt: instant(),
    ...timestamps,
  },
  (table) => [
    index().on(table.movieId, table.startsAt),
    check('shows_times_ordered', sql`${table.startsAt} < ${table.endsAt} and ${table.endsAt} <= ${table.screenFreeAt}`),
    check('shows_prices_positive', sql`least(${table.standardPrice}, ${table.premiumPrice}, ${table.reclinerPrice}) > 0`),
  ],
);

export const promoCodes = pgTable(
  'promo_codes',
  {
    id: id(),
    code: text().notNull().unique(),
    percentOff: integer().notNull(),
    // The first Indian day it works; null means at once.
    firstDay: date({ mode: 'string' }),
    // The last Indian day it works; null means no end.
    lastDay: date({ mode: 'string' }),
    // How many bookings may use it; null means no limit.
    maxUses: integer(),
    // The booking must cost at least this much before the discount; null means any price.
    minSpend: integer(),
    // Works once per customer, and only while they have no other paid booking.
    firstBooking: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    // Shown to every visitor as an offer; other codes work only for people who were told about them.
    isPublic: boolean().notNull().default(false),
    ...timestamps,
  },
  (table) => [
    check('promo_codes_format', sql`${table.code} ~ '^[A-Z0-9]{3,20}$'`),
    // Never the full price, because every booking needs a payment.
    check('promo_codes_percent_range', sql`${table.percentOff} between 1 and 90`),
    check('promo_codes_days_ordered', sql`${table.firstDay} <= ${table.lastDay}`),
    check('promo_codes_uses_positive', sql`${table.maxUses} > 0`),
    check('promo_codes_spend_positive', sql`${table.minSpend} > 0`),
  ],
);

export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    reference: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    showId: uuid()
      .notNull()
      .references(() => shows.id, { onDelete: 'restrict' }),
    status: bookingStatus().notNull().default('pending'),
    // What the customer pays, after the discount.
    total: integer().notNull(),
    discount: integer().notNull().default(0),
    promoCodeId: uuid().references(() => promoCodes.id, { onDelete: 'restrict' }),
    expiresAt: instant().notNull(),
    confirmedAt: instant(),
    // When staff let the customer in; a ticket works once.
    checkedInAt: instant(),
    // When staff handed over the snacks, which happens once.
    snacksGivenAt: instant(),
    confirmationSentAt: instant(),
    reminderSentAt: instant(),
    cancellationSentAt: instant(),
    // In the customer's own words, when they gave one.
    cancelReason: text(),
    reviewRequestSentAt: instant(),
    // Copied when booking so later edits cannot change a customer's history.
    movieTitle: text().notNull(),
    moviePosterUrl: text(),
    cinemaName: text().notNull(),
    cinemaAddress: text().notNull(),
    screenName: text().notNull(),
    startsAt: instant().notNull(),
    ...timestamps,
  },
  (table) => [
    index().on(table.userId, table.createdAt),
    index().on(table.showId),
    index().on(table.promoCodeId),
    index().on(table.status, table.expiresAt),
    check('bookings_total_positive', sql`${table.total} > 0`),
    check('bookings_discount_has_code', sql`${table.discount} >= 0 and (${table.discount} = 0 or ${table.promoCodeId} is not null)`),
    check('bookings_confirmed_has_time', sql`${table.status} <> 'confirmed' or ${table.confirmedAt} is not null`),
  ],
);

export const bookingSeats = pgTable(
  'booking_seats',
  {
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    seatId: uuid()
      .notNull()
      .references(() => seats.id, { onDelete: 'restrict' }),
    label: text().notNull(),
    category: seatCategory().notNull(),
    price: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.bookingId, table.seatId] }), check('booking_seats_price_positive', sql`${table.price} > 0`)],
);

export const snacks = pgTable(
  'snacks',
  {
    id: id(),
    name: text().notNull().unique(),
    price: integer().notNull(),
    // Null means that nobody has said so yet, and customers are not told anything.
    vegetarian: boolean(),
    // Such as milk, nuts. Null means that nobody has said so yet, not that there are none.
    allergens: text(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [check('snacks_price_positive', sql`${table.price} > 0`)],
);

export const bookingSnacks = pgTable(
  'booking_snacks',
  {
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    snackId: uuid()
      .notNull()
      .references(() => snacks.id, { onDelete: 'restrict' }),
    // Copied when ordering, like the price of a seat.
    name: text().notNull(),
    price: integer().notNull(),
    quantity: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.bookingId, table.snackId] }),
    check('booking_snacks_price_positive', sql`${table.price} > 0`),
    check('booking_snacks_quantity_range', sql`${table.quantity} between 1 and 10`),
  ],
);

// The primary key is what makes selling one seat twice impossible.
export const seatHolds = pgTable(
  'seat_holds',
  {
    showId: uuid()
      .notNull()
      .references(() => shows.id, { onDelete: 'restrict' }),
    seatId: uuid()
      .notNull()
      .references(() => seats.id, { onDelete: 'restrict' }),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    // Null once the seat is paid for: the hold never ends.
    heldUntil: instant(),
  },
  (table) => [primaryKey({ columns: [table.showId, table.seatId] }), index().on(table.bookingId)],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'restrict' }),
    orderId: text().notNull().unique(),
    paymentId: text().unique(),
    refundId: text().unique(),
    amount: integer().notNull(),
    status: paymentStatus().notNull().default('pending'),
    // Set when the money must go back; the status becomes refunded once the gateway has done it.
    refundRequestedAt: instant(),
    ...timestamps,
  },
  (table) => [
    index().on(table.bookingId),
    check('payments_amount_positive', sql`${table.amount} > 0`),
    check('payments_paid_has_id', sql`${table.status} not in ('paid', 'refunded') or ${table.paymentId} is not null`),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    movieId: uuid()
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rating: integer().notNull(),
    text: text().notNull().default(''),
    // The writer says that the text gives away the story, so readers open it themselves.
    spoiler: boolean().notNull().default(false),
    // An answer from the cinema that everyone can read under the review.
    reply: text(),
    ...timestamps,
  },
  (table) => [unique().on(table.movieId, table.userId), check('reviews_rating_range', sql`${table.rating} between 1 and 5`)],
);

export const reportReason = pgEnum('report_reason', ['offensive', 'spoiler', 'spam', 'other']);

// Customers who think that a review should not be here. Staff remove the review, or keep it and clear its reports.
export const reviewReports = pgTable(
  'review_reports',
  {
    reviewId: uuid()
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: reportReason().notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.reviewId, table.userId] })],
);

// Customers who found a review helpful.
export const reviewVotes = pgTable(
  'review_votes',
  {
    reviewId: uuid()
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (table) => [primaryKey({ columns: [table.reviewId, table.userId] })],
);

export const watchlist = pgTable(
  'watchlist',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    movieId: uuid()
      .notNull()
      .references(() => movies.id, { onDelete: 'cascade' }),
    // True while the customer waits for an email about the first showtimes.
    awaitsOpening: boolean().notNull().default(false),
    createdAt: timestamps.createdAt,
  },
  (table) => [primaryKey({ columns: [table.userId, table.movieId] })],
);

// Customers waiting for a free seat in a sold-out show. The row goes when the email is sent.
export const seatAlerts = pgTable(
  'seat_alerts',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    showId: uuid()
      .notNull()
      .references(() => shows.id, { onDelete: 'cascade' }),
    createdAt: timestamps.createdAt,
  },
  (table) => [primaryKey({ columns: [table.userId, table.showId] }), index().on(table.showId)],
);

export const messageTopic = pgEnum('message_topic', ['booking', 'payment', 'cinema', 'other']);

// Questions from customers, each with at most one answer from staff.
export const messages = pgTable(
  'messages',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topic: messageTopic().notNull().default('other'),
    text: text().notNull(),
    answer: text(),
    answeredAt: instant(),
    answerSentAt: instant(),
    ...timestamps,
  },
  (table) => [index().on(table.userId, table.createdAt), check('messages_answer_has_time', sql`(${table.answer} is null) = (${table.answeredAt} is null)`)],
);

// At most one row: the message that every visitor sees above the page.
export const notice = pgTable(
  'notice',
  {
    id: integer().primaryKey().default(1),
    text: text().notNull(),
    // The last Indian day it is shown; null means until somebody removes it.
    lastDay: date({ mode: 'string' }),
  },
  (table) => [check('notice_single_row', sql`${table.id} = 1`)],
);

// What administrators changed. Kept as plain text, so it still reads well after the thing itself is gone.
export const activity = pgTable(
  'activity',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text().notNull(),
    subject: text(),
    createdAt: timestamps.createdAt,
  },
  (table) => [index().on(table.createdAt)],
);

export const bookingRelations = relations(bookings, ({ one, many }) => ({
  user: one(users, { fields: [bookings.userId], references: [users.id] }),
  show: one(shows, { fields: [bookings.showId], references: [shows.id] }),
  seats: many(bookingSeats),
  snacks: many(bookingSnacks),
  promo: one(promoCodes, { fields: [bookings.promoCodeId], references: [promoCodes.id] }),
  payments: many(payments),
}));
export const paymentRelations = relations(payments, ({ one }) => ({ booking: one(bookings, { fields: [payments.bookingId], references: [bookings.id] }) }));
export const bookingSeatRelations = relations(bookingSeats, ({ one }) => ({
  booking: one(bookings, { fields: [bookingSeats.bookingId], references: [bookings.id] }),
  seat: one(seats, { fields: [bookingSeats.seatId], references: [seats.id] }),
}));

export const bookingSnackRelations = relations(bookingSnacks, ({ one }) => ({
  booking: one(bookings, { fields: [bookingSnacks.bookingId], references: [bookings.id] }),
}));

export const showRelations = relations(shows, ({ one }) => ({ movie: one(movies, { fields: [shows.movieId], references: [movies.id] }), screen: one(screens, { fields: [shows.screenId], references: [screens.id] }) }));
export const cinemaRelations = relations(cinemas, ({ many }) => ({ screens: many(screens) }));
export const screenRelations = relations(screens, ({ one, many }) => ({
  cinema: one(cinemas, { fields: [screens.cinemaId], references: [cinemas.id] }),
  seats: many(seats),
}));
export const seatRelations = relations(seats, ({ one }) => ({ screen: one(screens, { fields: [seats.screenId], references: [screens.id] }) }));

// Common questions with their answers, written by staff for every visitor.
export const questions = pgTable('questions', {
  id: id(),
  question: text().notNull(),
  answer: text().notNull(),
  // Lowest first. Equal ones keep the order in which they were written.
  position: integer().notNull().default(0),
  ...timestamps,
});
