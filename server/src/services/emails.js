import { and, asc, eq, exists, gt, isNotNull, isNull, lt, lte, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { bookings, messages, movies, payments, reviews, seatAlerts, shows, users, watchlist } from '../db/schema.js';
import { answerEmail, cancellationEmail, confirmationEmail, openingEmail, reminderEmail, reviewRequestEmail, seatsFreeEmail } from '../email/templates.js';
import { HttpError } from '../errors.js';
import { alertOf, listAlertsDue } from './alerts.js';
import { hasUpcomingShow } from './movies.js';
import { listMovieShows } from './shows.js';

const HOUR = 60 * 60_000;
const BATCH = 50;

const isUpcomingTicket = (now) => and(eq(bookings.status, 'confirmed'), gt(bookings.startsAt, new Date(now)));

// The customer has not turned these emails off in their profile.
const wants = (db, choice) => exists(db.select({ one: sql`1` }).from(users).where(and(eq(users.id, bookings.userId), choice)));

// The customer has neither reviewed the film nor been asked before, perhaps after another visit.
function notYetReviewed(db) {
  const asked = alias(bookings, 'asked');
  const askedShow = alias(shows, 'asked_show');
  const one = { one: sql`1` };
  const film = sql`(select movie_id from shows where shows.id = ${bookings.showId})`;
  return and(
    exists(db.select(one).from(movies).where(and(eq(movies.id, film), eq(movies.isActive, true)))),
    notExists(db.select(one).from(reviews).where(and(eq(reviews.userId, bookings.userId), eq(reviews.movieId, film)))),
    notExists(
      db
        .select(one)
        .from(asked)
        .innerJoin(askedShow, eq(askedShow.id, asked.showId))
        .where(and(eq(asked.userId, bookings.userId), eq(askedShow.movieId, film), isNotNull(asked.reviewRequestSentAt))),
    ),
  );
}

// What is sent about a booking, and when. `sentAt` is the column that remembers it, and `path` the page it links to.
const kinds = [
  // After a day the customer has long seen the ticket on the site, so an old failure is dropped.
  { sentAt: 'confirmationSentAt', write: confirmationEmail, due: (now) => and(isUpcomingTicket(now), gt(bookings.confirmedAt, new Date(now - 24 * HOUR))) },
  {
    sentAt: 'reminderSentAt',
    write: reminderEmail,
    // Someone who booked within these 3 hours has only just had the confirmation.
    due: (now, db) => and(isUpcomingTicket(now), wants(db, users.wantsReminders), lte(bookings.startsAt, new Date(now + 3 * HOUR)), lt(bookings.confirmedAt, sql`${bookings.startsAt} - interval '3 hours'`), isNull(bookings.checkedInAt)),
  },
  {
    sentAt: 'cancellationSentAt',
    write: cancellationEmail,
    // Only when money goes back: letting go of unpaid seats needs no email.
    due: (now, db) =>
      and(
        eq(bookings.status, 'cancelled'),
        exists(
          db
            .select({ one: sql`1` })
            .from(payments)
            .where(and(eq(payments.bookingId, bookings.id), gt(payments.refundRequestedAt, new Date(now - 24 * HOUR)))),
        ),
      ),
  },
  {
    sentAt: 'reviewRequestSentAt',
    write: reviewRequestEmail,
    path: (booking) => `/movies/${booking.show.movieId}#reviews`,
    // The day after the show; after three days the film is no longer fresh.
    due: (now, db) => and(eq(bookings.status, 'confirmed'), lte(bookings.startsAt, new Date(now - 20 * HOUR)), gt(bookings.startsAt, new Date(now - 72 * HOUR)), wants(db, users.wantsReviewRequests), notYetReviewed(db)),
  },
];

// Emails are looked up from the bookings instead of being sent by the payment, so a mail failure can never affect a booking.
export function createEmails({ db, mailer, siteUrl }) {
  // `write` makes the message and `undo` lets a later run try again. Returns false when that is needed.
  async function deliver(what, write, undo) {
    try {
      await mailer.send(await write());
      return true;
    } catch (error) {
      console.error(`Email for ${what} failed:`, error.message);
      // An address that the mail server rejects for good is not tried again.
      if (error.code === 'EENVELOPE' && error.responseCode >= 500) return true;
      await undo();
      return false;
    }
  }

  async function compose({ write, path = () => `/bookings/${id}` }, id) {
    const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, id), with: { user: { columns: { name: true, email: true } }, show: { columns: { cancelledAt: true, format: true, language: true, subtitles: true, movieId: true } }, seats: { columns: { label: true }, with: { seat: { columns: { wheelchair: true } } } }, snacks: { columns: { name: true, quantity: true } }, payments: { columns: { amount: true, refundRequestedAt: true } } } });
    return { to: booking.user.email, ...write(booking, `${siteUrl}${path(booking)}`, `${siteUrl}/profile`) };
  }

  async function sendOne({ sentAt, write, path }, id, due) {
    // Marking first means two runs at the same moment cannot both send it.
    // shortcut: an email is lost if the server stops during this second; use a mail queue if that ever matters.
    const [claimed] = await db
      .update(bookings)
      .set({ [sentAt]: new Date() })
      .where(and(eq(bookings.id, id), due))
      .returning({ id: bookings.id });
    if (!claimed) return true;
    return deliver(
      `booking ${id}`,
      () => compose({ write, path }, id),
      () => db.update(bookings).set({ [sentAt]: null }).where(eq(bookings.id, id)),
    );
  }

  // `describe` gives four things for each row: `claim`, a query that returns nothing if another run was faster, then what to log, write and undo.
  // Returns how many have to be tried again.
  async function sendEach(rows, describe) {
    let failed = 0;
    for (const row of rows) {
      const { claim, what, write, undo } = describe(row);
      const [claimed] = await claim;
      if (claimed && !(await deliver(what, write, () => undo(claimed)))) failed += 1;
    }
    return failed;
  }

  // Tells customers that a film they saved can now be booked.
  async function announceOpenings() {
    const waiting = await db
      .select({ movie: { id: movies.id, title: movies.title }, user: { id: users.id, name: users.name, email: users.email } })
      .from(watchlist)
      .innerJoin(movies, eq(movies.id, watchlist.movieId))
      .innerJoin(users, eq(users.id, watchlist.userId))
      .where(and(watchlist.awaitsOpening, users.wantsOpenings, eq(movies.isActive, true), hasUpcomingShow(db)))
      .orderBy(asc(watchlist.createdAt))
      .limit(BATCH);
    return sendEach(waiting, ({ movie, user }) => {
      const entry = and(eq(watchlist.userId, user.id), eq(watchlist.movieId, movie.id));
      return {
        claim: db.update(watchlist).set({ awaitsOpening: false }).where(and(entry, watchlist.awaitsOpening)).returning({ movieId: watchlist.movieId }),
        what: `the opening of film ${movie.id}`,
        write: async () => ({ to: user.email, ...openingEmail({ movie, user, shows: await listMovieShows(db, movie.id) }, `${siteUrl}/movies/${movie.id}`, `${siteUrl}/profile`) }),
        undo: () => db.update(watchlist).set({ awaitsOpening: true }).where(entry),
      };
    });
  }

  // Tells customers that a sold-out show has a free seat again.
  async function announceFreeSeats() {
    return sendEach(await listAlertsDue(db, BATCH), ({ show, user }) => ({
      claim: db.delete(seatAlerts).where(alertOf(user.id, show.id)).returning(),
      what: `free seats in show ${show.id}`,
      write: async () => ({ to: user.email, ...seatsFreeEmail({ show, user }, `${siteUrl}/shows/${show.id}`) }),
      undo: (alert) => db.insert(seatAlerts).values(alert).onConflictDoNothing(),
    }));
  }

  // Sends the answers of staff to the customers who asked.
  async function sendAnswers() {
    // After a day the customer has long seen the answer on the site.
    const due = and(isNull(messages.answerSentAt), gt(messages.answeredAt, new Date(Date.now() - 24 * HOUR)));
    const found = await db.select({ message: messages, user: { name: users.name, email: users.email } }).from(messages).innerJoin(users, eq(users.id, messages.userId)).where(due).orderBy(messages.answeredAt).limit(BATCH);
    return sendEach(found, ({ message, user }) => ({
      claim: db.update(messages).set({ answerSentAt: new Date() }).where(and(eq(messages.id, message.id), due)).returning({ id: messages.id }),
      what: `message ${message.id}`,
      write: async () => ({ to: user.email, ...answerEmail({ message, user }, `${siteUrl}/help`) }),
      undo: () => db.update(messages).set({ answerSentAt: null }).where(eq(messages.id, message.id)),
    }));
  }

  // Sends everything that is due and returns how many emails have to be tried again.
  async function sendDue() {
    if (!mailer) return 0;
    let failed = 0;
    for (const kind of kinds) {
      const due = and(isNull(bookings[kind.sentAt]), kind.due(Date.now(), db));
      // One order for every run, so that two runs cannot each ask for a review of the same film.
      const found = await db.select({ id: bookings.id }).from(bookings).where(due).orderBy(bookings.id).limit(BATCH);
      for (const { id } of found) if (!(await sendOne(kind, id, due))) failed += 1;
    }
    return failed + (await announceOpenings()) + (await announceFreeSeats()) + (await sendAnswers());
  }

  // The customer asked for it and waits, so unlike the other emails this one reports a failure. Returns the address.
  async function sendTicket(id) {
    const failed = (status) => new HttpError(status, 'EMAIL_NOT_SENT', 'The email could not be sent. Your ticket is on this page, and you can print it.');
    if (!mailer) throw failed(503);
    const message = await compose({ write: confirmationEmail }, id);
    try {
      await mailer.send(message);
    } catch (error) {
      console.error(`Ticket email for booking ${id} failed:`, error.message);
      throw failed(502);
    }
    return message.to;
  }

  return {
    sendDue,
    sendTicket,
    // For requests: answers at once and never fails. The background job repeats what did not work.
    sendSoon() {
      sendDue().catch((error) => console.error('Sending emails failed:', error.message));
    },
  };
}
