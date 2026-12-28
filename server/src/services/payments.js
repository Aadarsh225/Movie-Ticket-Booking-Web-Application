import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { bookings, bookingSeats, payments, shows } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { getBooking, isRefundable } from './bookings.js';
import { LATE_GRACE } from './pricing.js';
import { holdSeats, releaseSeats } from './seats.js';
import { getBookableShow } from './shows.js';

// Starts paying for a booking. The amount comes only from the booking, never from the request.
export async function startPayment(db, gateway, user, bookingId) {
  return db.transaction(async (tx) => {
    // The lock makes a double click reuse one order.
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
      .for('update');
    if (!booking) throw new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking was not found.');
    if (booking.status === 'confirmed') throw new HttpError(409, 'ALREADY_PAID', 'This booking is already paid.');
    if (booking.status !== 'pending' || booking.expiresAt <= new Date()) {
      throw new HttpError(409, 'BOOKING_NOT_PAYABLE', 'This booking can no longer be paid. Choose your seats again.');
    }

    const open = await tx.query.payments.findFirst({ where: and(eq(payments.bookingId, booking.id), eq(payments.status, 'pending')) });
    if (open) return { orderId: open.orderId, amount: open.amount };
    const order = await gateway.createOrder({ amount: booking.total, reference: booking.reference });
    await tx.insert(payments).values({ bookingId: booking.id, orderId: order.id, amount: booking.total });
    return { orderId: order.id, amount: booking.total };
  });
}

// Records a payment the gateway has vouched for. Safe to repeat and to run twice at once.
// When the booking cannot be honoured any more, the money goes back.
export async function settlePayment(db, gateway, { orderId, paymentId }) {
  const known = await db.query.payments.findFirst({ where: eq(payments.orderId, orderId) });
  if (!known) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'This payment was not found.');

  await db.transaction(async (tx) => {
    // The booking is always locked before its payments, so two settlements cannot block each other.
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, known.bookingId)).for('update');
    const recorded = await tx
      .update(payments)
      .set({ status: 'paid', paymentId })
      // A declined attempt may be followed by an approved one for the same order.
      .where(and(eq(payments.id, known.id), inArray(payments.status, ['pending', 'failed'])))
      .returning({ id: payments.id });
    if (recorded.length === 0) return;

    // An order from before a promo code changed the price no longer fits: it is returned and the booking waits on.
    const fits = known.amount === booking.total;
    if (fits && (await secureSeats(tx, booking))) {
      await tx.update(bookings).set({ status: 'confirmed', confirmedAt: new Date() }).where(eq(bookings.id, booking.id));
      return;
    }
    // A booking confirmed by another payment stays as it is; only this extra payment is returned.
    if (fits && booking.status !== 'confirmed') await cancelAndRelease(tx, booking.id);
    await tx.update(payments).set({ refundRequestedAt: new Date() }).where(eq(payments.id, known.id));
  });
  await issueRefunds(db, gateway, eq(payments.id, known.id));
}

async function cancelAndRelease(tx, bookingId, cancelReason) {
  await tx.update(bookings).set({ status: 'cancelled', cancelReason }).where(eq(bookings.id, bookingId));
  await releaseSeats(tx, bookingId);
}

// Pays back what is due and returns how many refunds are still open. The request is stored first, so a refund that fails here can be tried again later.
export async function issueRefunds(db, gateway, only) {
  const due = and(eq(payments.status, 'paid'), isNotNull(payments.refundRequestedAt), only);
  let failed = 0;
  for (const { id } of await db.select({ id: payments.id }).from(payments).where(due)) {
    try {
      await db.transaction(async (tx) => {
        // Holding the lock while the gateway works keeps a second attempt from starting.
        const [payment] = await tx.select().from(payments).where(and(eq(payments.id, id), due)).for('update');
        if (!payment) return;
        const refund = await gateway.refund({ paymentId: payment.paymentId, amount: payment.amount });
        await tx.update(payments).set({ status: 'refunded', refundId: refund.id }).where(eq(payments.id, id));
      });
    } catch (error) {
      failed += 1;
      console.error(`Refund of payment ${id} failed and stays due:`, error.message);
    }
  }
  return failed;
}

// Once its time is up, a booking no longer stops administrators from moving or withdrawing the show.
async function isStillOffered(tx, booking) {
  await tx.select({ id: shows.id }).from(shows).where(eq(shows.id, booking.showId)).for('key share');
  try {
    const show = await getBookableShow(tx, booking.showId);
    return show.startsAt.getTime() === booking.startsAt.getTime();
  } catch (error) {
    if (error.code !== 'SHOW_NOT_AVAILABLE') throw error;
    return false;
  }
}

// Makes the seats permanent. Shortly after the time ran out this still works, unless someone else took a seat or the show changed.
async function secureSeats(tx, booking) {
  if (!['pending', 'expired'].includes(booking.status)) return false;
  const late = Date.now() - booking.expiresAt;
  if (late >= LATE_GRACE || (late >= 0 && !(await isStillOffered(tx, booking)))) return false;
  const chosen = await tx.query.bookingSeats.findMany({ where: eq(bookingSeats.bookingId, booking.id) });
  try {
    // A nested transaction, so that failing to get one seat undoes the others but keeps the payment.
    await tx.transaction((inner) => holdSeats(inner, { showId: booking.showId, seatIds: chosen.map((seat) => seat.seatId), bookingId: booking.id, heldUntil: null }));
    return true;
  } catch (error) {
    if (error.code !== 'SEATS_TAKEN') throw error;
    return false;
  }
}

// The browser reports a payment here, but only the gateway's signature makes it count.
export async function verifyPayment(db, gateway, user, { orderId, paymentId, signature }) {
  if (!gateway.isPaymentGenuine({ orderId, paymentId, signature })) throw new HttpError(400, 'INVALID_SIGNATURE', 'This payment could not be verified.');
  const bookingId = await ownBookingId(db, user, orderId);
  await settlePayment(db, gateway, { orderId, paymentId });
  return getBooking(db, user, bookingId);
}

export async function ownBookingId(db, user, orderId) {
  const [own] = await db
    .select({ id: bookings.id })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(eq(payments.orderId, orderId), eq(bookings.userId, user.id)));
  if (!own) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'This payment was not found.');
  return own.id;
}

// A decline never undoes a payment that has already succeeded.
export async function recordDecline(db, orderId) {
  await db.update(payments).set({ status: 'failed' }).where(and(eq(payments.orderId, orderId), eq(payments.status, 'pending')));
}

// Cancels a booking, frees its seats and returns the money if it was paid. Safe to repeat.
// `check` sees the locked booking and throws when it may not be cancelled.
export async function cancelAndRefund(db, gateway, condition, check, reason) {
  const id = await db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(condition).for('update');
    if (!booking) throw new HttpError(404, 'BOOKING_NOT_FOUND', 'This booking was not found.');
    if (booking.status === 'cancelled') return booking.id;
    check(booking);
    await cancelAndRelease(tx, booking.id, reason);
    await tx
      .update(payments)
      .set({ refundRequestedAt: new Date() })
      .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'paid')));
    return booking.id;
  });
  // Outside the transaction, so a gateway failure cannot undo the cancellation. Repeating tries the refund again.
  await issueRefunds(db, gateway, eq(payments.bookingId, id));
}

// Refunds everyone who had seats for a cancelled show. A job repeats it, so nobody is forgotten when it stops halfway.
// shortcut: one refund after another, which takes long for a full screen with a slow gateway; answer the administrator first if that happens.
export async function cancelBookingsOfCancelledShows(db, gateway, only) {
  const affected = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(shows, eq(shows.id, bookings.showId))
    .where(and(isNotNull(shows.cancelledAt), inArray(bookings.status, ['pending', 'confirmed']), only));
  for (const { id } of affected) await cancelAndRefund(db, gateway, eq(bookings.id, id), () => {});
  return affected.length;
}

export async function cancelOwnBooking(db, gateway, user, id, reason) {
  const check = (booking) => {
    if (booking.checkedInAt) throw new HttpError(409, 'ALREADY_CHECKED_IN', 'This ticket has already been used.');
    if (booking.snacksGivenAt) throw new HttpError(409, 'SNACKS_COLLECTED', 'You have already collected your snacks, so this booking can no longer be cancelled.');
    if (booking.status === 'confirmed' && !isRefundable(booking)) throw new HttpError(409, 'TOO_LATE_TO_CANCEL', 'Paid tickets can be cancelled up to 2 hours before the show.');
    if (booking.status === 'expired') throw new HttpError(409, 'NOT_CANCELLABLE', 'This booking has already expired.');
  };
  await cancelAndRefund(db, gateway, and(eq(bookings.id, id), eq(bookings.userId, user.id)), check, reason);
  return getBooking(db, user, id);
}
