import { Link } from 'react-router';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { describeVersion } from '../../lib/formats.js';
import { useApi } from '../../lib/useApi.js';
import SwitchButton from '../auth/SwitchButton.jsx';

const MAX_OTHERS = 4;

// The nearest in time that still have seats, in the same city. An extra: nothing appears without any, or when they cannot be loaded.
function OtherShows({ show }) {
  const { data } = useApi(`/movies/${show.movie.id}/shows`);
  const distance = ({ startsAt }) => Math.abs(new Date(startsAt) - new Date(show.startsAt));
  const others = (data?.items ?? [])
    .filter((other) => other.id !== show.id && other.cinema.city === show.cinema.city && other.takenSeats < other.seatCount)
    .toSorted((a, b) => distance(a) - distance(b))
    .slice(0, MAX_OTHERS);
  if (others.length === 0) return null;
  return (
    <section aria-labelledby="other-shows" className="mt-3 w-full border-t border-seam pt-4">
      <h3 id="other-shows" className="text-2xl">
        Other showtimes with free seats
      </h3>
      <ul className="mt-3 flex flex-wrap justify-center gap-3">
        {others.map((other) => (
          <li key={other.id}>
            <Link to={`/shows/${other.id}`} className="block rounded-md border border-seam px-4 py-2 hover:border-marquee">
              <span className="block font-semibold">
                {formatShowDay(other.startsAt)}, {formatShowTime(other.startsAt)}
              </span>
              <span className="block text-sm text-haze">
                {other.cinema.name}, {describeVersion(other)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function SoldOut({ show }) {
  return (
    <div className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-3 rounded-xl bg-midnight p-5 text-center">
      <p>
        <strong>Every seat is taken.</strong> We can email you when one is free again.
      </p>
      <SwitchButton
        path={`/shows/${show.id}/alert`}
        labels={['Email me when a seat is free', 'Stop waiting for a seat']}
        messages={['You will not get an email about this showtime', 'We will email you when a seat is free']}
        signIn="Sign in to get an email"
      />
      <OtherShows show={show} />
    </div>
  );
}
