import { Link } from 'react-router';
import { formatShowTime, indianDate } from '../../lib/format.js';
import { describeVersion } from '../../lib/formats.js';
import { useApi } from '../../lib/useApi.js';

// The same film at the same cinema on the same day. An extra: nothing appears without any, or when they cannot be loaded.
export default function OtherTimes({ show }) {
  const { data } = useApi(`/movies/${show.movie.id}/shows?date=${indianDate(show.startsAt)}`);
  const others = (data?.items ?? []).filter((other) => other.id !== show.id && other.cinema.id === show.cinema.id && other.takenSeats < other.seatCount);
  if (others.length === 0) return null;
  return (
    <nav aria-labelledby="other-times" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <p id="other-times">Other times here on this day</p>
      <ul className="flex flex-wrap gap-2">
        {others.map((other) => (
          <li key={other.id}>
            <Link to={`/shows/${other.id}`} className="inline-flex min-h-11 flex-wrap items-center gap-x-2 rounded-md border border-seam px-3 hover:border-marquee">
              <span className="font-semibold">{formatShowTime(other.startsAt)}</span> <span className="text-sm text-haze">{describeVersion(other)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
