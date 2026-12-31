import { useState } from 'react';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import Countdown from './Countdown.jsx';

// Leads a customer who left before paying back to the seats that are still held.
export default function UnfinishedBooking({ booking, onEnd }) {
  const [asking, setAsking] = useState(false);
  const notify = useToast();

  function finish() {
    notify('Your seats are free for others again.');
    // The button goes, so the focus needs another place.
    document.getElementById('main').focus({ preventScroll: true });
    onEnd();
  }

  return (
    <section aria-label="Unfinished booking" className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border border-marquee bg-midnight p-5">
        <div>
          <h2 className="text-3xl">Your seats are waiting</h2>
          <p className="mt-1">
            {booking.movieTitle}, {formatShowDay(booking.startsAt)}, {formatShowTime(booking.startsAt)}, {booking.seats.length} {booking.seats.length === 1 ? 'seat' : 'seats'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <p className="flex items-baseline gap-2">
            <Countdown key={`${booking.id} ${booking.secondsLeft}`} seconds={booking.secondsLeft} onEnd={onEnd} /> left to pay
          </p>
          <Button to={`/bookings/${booking.id}`}>Finish booking</Button>
          <Button variant="quiet" onClick={() => setAsking(true)}>
            Let the seats go
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        title="Let the seats go?"
        message={`Someone else can then book your ${booking.seats.length === 1 ? 'seat' : 'seats'} for ${booking.movieTitle}. You have not paid anything.`}
        confirmLabel="Let them go"
        send={() => api.post(`/bookings/${booking.id}/cancel`)}
        onClose={() => setAsking(false)}
        onDone={finish}
      />
    </section>
  );
}
