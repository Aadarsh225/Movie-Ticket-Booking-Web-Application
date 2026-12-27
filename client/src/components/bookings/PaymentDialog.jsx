import { useState } from 'react';
import { api } from '../../lib/api.js';
import { formatPrice } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';

// The booking as the server sees it after paying, or { declined: true }.
async function pay(bookingId, approve) {
  // Asking again reuses an open order, and starts a new one after a decline.
  const { data: order } = await api.post(`/bookings/${bookingId}/payment`);
  const { data: result } = await api.post('/demo-gateway/pay', { orderId: order.orderId, approve });
  if (!result.approved) return { data: { declined: true } };
  const { orderId, paymentId, signature } = result;
  return api.post('/payments/verify', { orderId, paymentId, signature });
}

function DemoPayment({ booking, onClose, onSettled }) {
  const { busy, error, submit } = useSubmit();
  const [declined, setDeclined] = useState(false);

  async function send(approve) {
    setDeclined(false);
    const result = await submit(() => pay(booking.id, approve));
    if (result?.declined) setDeclined(true);
    else if (result) onSettled(result);
  }

  // These mean the booking changed meanwhile, for example because the payment was already recorded.
  const outdated = ['ALREADY_PAID', 'BOOKING_NOT_PAYABLE'].includes(error?.code);

  return (
    <>
      <p className="rounded-md bg-velvet px-4 py-3">This is a demonstration. No money is taken and no card details are needed.</p>
      <p className="mt-5 flex items-baseline justify-between">
        {booking.movieTitle} <strong className="font-display text-4xl leading-none">{formatPrice(booking.total)}</strong>
      </p>
      {declined && (
        <p role="alert" className="mt-4 text-blush">
          The payment was declined and nothing was charged. Your seats are still held, so you can try again.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-blush">
          {error.message}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {outdated ? (
          <Button onClick={onClose}>Show the booking</Button>
        ) : (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => send(false)}>
              Decline payment
            </Button>
            <Button loading={busy} onClick={() => send(true)}>
              Approve payment
            </Button>
          </>
        )}
      </div>
    </>
  );
}

export default function PaymentDialog({ open, booking, onClose, onSettled }) {
  return (
    <Modal open={open} title="Demo payment" onClose={onClose}>
      <DemoPayment booking={booking} onClose={onClose} onSettled={onSettled} />
    </Modal>
  );
}
