import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import Button from '../ui/Button.jsx';
import Countdown from './Countdown.jsx';

// Leads a customer who left before paying back to the seats that are still held. Nothing when there are none.
export default function UnfinishedBooking() {
  const { data, reload } = useApi('/bookings?limit=50');
  const [booking] = (data?.items ?? []).filter(({ status }) => status === 'pending').toSorted((a, b) => a.secondsLeft - b.secondsLeft);
  if (!booking) return null;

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
            <Countdown key={`${booking.id} ${booking.secondsLeft}`} seconds={booking.secondsLeft} onEnd={reload} /> left to pay
          </p>
          <Button to={`/bookings/${booking.id}`}>Finish booking</Button>
        </div>
      </div>
    </section>
  );
}
