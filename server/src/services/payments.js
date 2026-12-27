import { and, eq } from 'drizzle-orm';
import { bookings, payments } from '../db/schema.js';
import { HttpError } from '../errors.js';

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
