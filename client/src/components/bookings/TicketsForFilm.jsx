import { Link } from 'react-router';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

// Reminds a customer of the tickets they already have for a film. Nothing without any.
export default function TicketsForFilm({ movieId }) {
  // shortcut: looks at the next 50 bookings; ask the server for one film if customers ever have more.
  const { data } = useApi('/bookings?limit=50');
  const tickets = (data?.items ?? []).filter((booking) => booking.movieId === movieId && booking.status === 'confirmed');
  if (tickets.length === 0) return null;
  return (
    <section aria-label="Your tickets for this film" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <div className="rounded-xl bg-midnight p-5">
        <h2 className="text-3xl">You have tickets for this film</h2>
        <ul className="mt-2">
          {tickets.map(({ id, startsAt, cinemaName }) => (
            <li key={id}>
              <Link to={`/bookings/${id}`} className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                {formatShowDay(startsAt)}, {formatShowTime(startsAt)}, {cinemaName}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
