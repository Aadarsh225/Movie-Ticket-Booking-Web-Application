import { daysAway, formatShowDay, formatShowTime } from '../../lib/format.js';
import { seatName } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import MapLink from '../ui/MapLink.jsx';

// The ticket a customer needs next, so it is one tap away at the cinema.
export default function NextFilm({ booking }) {
  return (
    <section aria-label="Your next film" className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl bg-midnight p-5">
        <div>
          <h2 className="text-3xl">Your next film: {booking.movieTitle}</h2>
          <p className="mt-1">
            {formatShowDay(booking.startsAt)} ({daysAway(booking.startsAt)}), {formatShowTime(booking.startsAt)}, {booking.cinemaName}, {booking.screenName}
          </p>
          <p className="text-haze">
            {booking.seats.length === 1 ? 'Seat' : 'Seats'} {booking.seats.map(seatName).join(', ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <MapLink place={`${booking.cinemaName}, ${booking.cinemaAddress}`} />
          <Button variant="secondary" to={`/bookings/${booking.id}`}>
            Show ticket
          </Button>
        </div>
      </div>
    </section>
  );
}
