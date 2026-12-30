import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { seatName } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';

// Scanning opens the booking for staff; anyone else is refused there.
const codeOf = (booking) => `${window.location.origin}/admin/bookings?q=${booking.reference}`;

// Keeps the screen on while it is shown. A browser that cannot, or refuses to save power, shows the code all the same.
function LargeCode({ booking }) {
  useEffect(() => {
    let lock;
    let closed = false;
    navigator.wakeLock
      ?.request('screen')
      .then((granted) => {
        lock = granted;
        if (closed) lock.release();
      })
      .catch(() => {});
    return () => {
      closed = true;
      lock?.release();
    };
  }, []);

  return (
    <div className="text-center">
      <QRCodeSVG value={codeOf(booking)} title={`Large ticket code for booking ${booking.reference}`} size={320} marginSize={3} className="mx-auto h-auto w-full max-w-80 rounded-md" />
      <p className="mt-4 font-display text-4xl font-bold tracking-wider">{booking.reference}</p>
      <p className="mt-2 font-semibold break-words">{booking.movieTitle}</p>
      <p>
        {formatShowDay(booking.startsAt)}, {formatShowTime(booking.startsAt)}, {booking.screenName}
      </p>
      <p>
        {booking.seats.length === 1 ? 'Seat' : 'Seats'} {booking.seats.map(seatName).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', ')}
      </p>
    </div>
  );
}

export default function TicketCode({ booking }) {
  const [large, setLarge] = useState(false);
  const isNeeded = !booking.checkedInAt && new Date(booking.endsAt) > new Date();
  return (
    <div className="mt-6 flex flex-wrap items-center gap-5 rounded-xl bg-midnight p-5 sm:p-7">
      <QRCodeSVG value={codeOf(booking)} title={`Ticket code for booking ${booking.reference}`} size={144} marginSize={3} className="shrink-0 rounded-md" />
      <div className="min-w-40 flex-1">
        <p>{booking.checkedInAt ? 'This ticket has been used. Enjoy the film.' : 'Staff scan this code at the entrance.'}</p>
        {isNeeded && (
          <Button variant="secondary" className="mt-3 print:hidden" onClick={() => setLarge(true)}>
            Show large code
          </Button>
        )}
      </div>
      <Modal open={large} onClose={() => setLarge(false)} title="Your ticket">
        <LargeCode booking={booking} />
      </Modal>
    </div>
  );
}
