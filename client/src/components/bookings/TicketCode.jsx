import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/toast-context.js';
import { saveFile } from '../../lib/download.js';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { ticketPicture } from '../../lib/ticket-picture.js';
import { seatName } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';

// Scanning opens the booking for staff; anyone else is refused there.
const codeOf = (booking) => `${window.location.origin}/admin/bookings?q=${booking.reference}`;

const seatsOf = ({ seats }) => `${seats.length === 1 ? 'Seat' : 'Seats'} ${seats.map(seatName).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join(', ')}`;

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
      <p>{seatsOf(booking)}</p>
    </div>
  );
}

export default function TicketCode({ booking }) {
  const [large, setLarge] = useState(false);
  const code = useRef(null);
  const notify = useToast();
  const isNeeded = !booking.checkedInAt && new Date(booking.endsAt) > new Date();

  async function savePicture() {
    const { reference, movieTitle, startsAt, cinemaName, screenName } = booking;
    const title = movieTitle.length > 45 ? `${movieTitle.slice(0, 44)}…` : movieTitle;
    try {
      const picture = await ticketPicture(code.current, [reference, title, `${formatShowDay(startsAt)}, ${formatShowTime(startsAt)}`, `${cinemaName}, ${screenName}`, seatsOf(booking)]);
      saveFile(`ticket-${reference}.png`, 'image/png', picture);
    } catch {
      notify('Your browser cannot make the picture. Print the ticket instead.', 'error');
    }
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-5 rounded-xl bg-midnight p-5 sm:p-7">
      <QRCodeSVG ref={code} value={codeOf(booking)} title={`Ticket code for booking ${booking.reference}`} size={144} marginSize={3} className="shrink-0 rounded-md" />
      <div className="min-w-40 flex-1">
        <p>{booking.checkedInAt ? 'This ticket has been used. Enjoy the film.' : 'Staff scan this code at the entrance.'}</p>
        {isNeeded && (
          <div className="print:hidden">
            <div className="mt-3 flex flex-wrap gap-3">
              <Button variant="secondary" onClick={() => setLarge(true)}>
                Show large code
              </Button>
              <Button variant="secondary" onClick={savePicture}>
                Save as picture
              </Button>
            </div>
            <p className="mt-3 text-sm text-haze">The picture works without internet. Whoever has it can use your ticket.</p>
          </div>
        )}
      </div>
      <Modal open={large} onClose={() => setLarge(false)} title="Your ticket">
        <LargeCode booking={booking} />
      </Modal>
    </div>
  );
}
