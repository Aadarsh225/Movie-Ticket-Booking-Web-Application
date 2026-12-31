import { Link } from 'react-router';
import { formatPrice, formatShowTime } from '../../lib/format.js';
import { describeVersion } from '../../lib/formats.js';

function Availability({ show }) {
  const left = show.seatCount - show.takenSeats;
  if (left <= 0) return <span className="block text-sm font-semibold text-blush">Sold out</span>;
  if (left <= show.seatCount * 0.2) return <span className="block text-sm font-semibold text-marquee">Filling fast, {left} left</span>;
  return null;
}

const cheapest = (show) => Math.min(...Object.values(show.prices));

// Start times that lead to the seats. The lowest price is marked among `among`, for example every show of the day.
export default function ShowtimeLinks({ shows, among = shows }) {
  const prices = among.filter((show) => show.seatCount > show.takenSeats).map(cheapest);
  const lowest = Math.min(...prices);
  // When all cost the same there is nothing to point out.
  const isBargain = (show) => show.seatCount > show.takenSeats && cheapest(show) === lowest && prices.some((price) => price > lowest);

  return (
    <ul className="mt-4 flex flex-wrap gap-3">
      {shows.map((show) => (
        <li key={show.id}>
          <Link to={`/shows/${show.id}`} className="block rounded-md border border-seam px-4 py-2 hover:border-marquee">
            <span className="block text-lg font-semibold">{formatShowTime(show.startsAt)}</span>
            <span className="block text-sm text-haze">
              {show.screen.name}, {describeVersion(show)}, from {formatPrice(cheapest(show))}
            </span>
            {isBargain(show) && <span className="block text-sm font-semibold text-marquee">Lowest price</span>}
            {show.note && <span className="mt-1 block max-w-60 text-sm break-words">{show.note}</span>}
            {/* Still a link when sold out, because an unpaid seat may become free again. */}
            <Availability show={show} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
