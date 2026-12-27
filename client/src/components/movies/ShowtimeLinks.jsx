import { Link } from 'react-router';
import { formatPrice, formatShowTime } from '../../lib/format.js';

// Start times that lead to the seats.
export default function ShowtimeLinks({ shows }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-3">
      {shows.map((show) => (
        <li key={show.id}>
          <Link to={`/shows/${show.id}`} className="block rounded-md border border-seam px-4 py-2 hover:border-marquee">
            <span className="block text-lg font-semibold">{formatShowTime(show.startsAt)}</span>
            <span className="block text-sm text-haze">
              {show.screen.name}, from {formatPrice(Math.min(...Object.values(show.prices)))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
