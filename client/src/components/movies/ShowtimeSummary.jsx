import { formatPrice, formatShowDay, formatShowTime } from '../../lib/format.js';

const countOf = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// "12 showtimes at 3 cinemas, tickets from ₹200. The last one so far is on …". The shows are in order of time. Only shows that still have seats give the price.
// At one cinema it counts the films instead: "12 showtimes of 5 films".
export default function ShowtimeSummary({ shows, atCinema = false }) {
  const places = atCinema ? countOf(new Set(shows.map((show) => show.movie.id)).size, 'film') : countOf(new Set(shows.map((show) => show.cinema.id)).size, 'cinema');
  const prices = shows.filter((show) => show.takenSeats < show.seatCount).flatMap((show) => Object.values(show.prices));
  return (
    <p className="mb-6 text-lg">
      {countOf(shows.length, 'showtime')} {atCinema ? 'of' : 'at'} {places}, {prices.length > 0 ? `tickets from ${formatPrice(Math.min(...prices))}` : 'all sold out'}
      {shows.length > 1 && <span className="block text-base text-haze">The last one so far is on {formatShowDay(shows.at(-1).startsAt)}, {formatShowTime(shows.at(-1).startsAt)}</span>}
    </p>
  );
}
