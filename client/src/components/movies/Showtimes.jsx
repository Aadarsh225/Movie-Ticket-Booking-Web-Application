import { useState } from 'react';
import { Link } from 'react-router';
import { formatPrice, formatShowDay, formatShowTime } from '../../lib/format.js';
import { groupBy } from '../../lib/groupBy.js';
import { useApi } from '../../lib/useApi.js';
import { cityOptions, useCity } from '../../lib/useCity.js';
import { favouritesFirst, useFavourites } from '../../lib/useFavourites.js';
import Checkbox from '../ui/Checkbox.jsx';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';
import ShowsByDay from './ShowsByDay.jsx';
import ShowtimeFilters from './ShowtimeFilters.jsx';
import ShowtimeLinks from './ShowtimeLinks.jsx';

function CinemaShowtimes({ shows }) {
  const [favourites] = useFavourites();
  return (
    <ShowsByDay shows={shows}>
      {(dayShows) => {
        const byCinema = groupBy(dayShows, (show) => show.cinema.id);
        const cinemas = [...byCinema.values()].map(([show]) => show.cinema);
        return (
          <ul className="mt-6 space-y-4">
            {favouritesFirst(cinemas, favourites).map((cinema) => (
              <li key={cinema.id} className="rounded-lg bg-midnight p-5">
                <h3 className="text-3xl">
                  <Link to={`/cinemas/${cinema.id}`} className="hover:underline">
                    {cinema.name}
                  </Link>
                </h3>
                {favourites.includes(cinema.id) && <p className="font-semibold text-marquee">Favourite</p>}
                <p className="mt-1 text-haze">
                  {cinema.address}, {cinema.city}
                </p>
                <ShowtimeLinks shows={byCinema.get(cinema.id)} />
              </li>
            ))}
          </ul>
        );
      }}
    </ShowsByDay>
  );
}

const countOf = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// "12 showtimes at 3 cinemas, tickets from ₹200. The last one so far is on …". The shows are in order of time. Only shows that still have seats give the price.
function Summary({ shows }) {
  const cinemas = new Set(shows.map((show) => show.cinema.id)).size;
  const prices = shows.filter((show) => show.takenSeats < show.seatCount).flatMap((show) => Object.values(show.prices));
  return (
    <p className="mb-6 text-lg">
      {countOf(shows.length, 'showtime')} at {countOf(cinemas, 'cinema')}, {prices.length > 0 ? `tickets from ${formatPrice(Math.min(...prices))}` : 'all sold out'}
      {shows.length > 1 && <span className="block text-base text-haze">The last one so far is on {formatShowDay(shows.at(-1).startsAt)}, {formatShowTime(shows.at(-1).startsAt)}</span>}
    </p>
  );
}

function CityShowtimes({ shows }) {
  const [city, chooseCity] = useCity();
  const [favourites] = useFavourites();
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const options = cityOptions(shows.map((show) => show.cinema.city), city);
  const nearby = city ? shows.filter((show) => show.cinema.city === city) : shows;
  const isFavourite = (show) => favourites.includes(show.cinema.id);
  // Without a favourite here, or with nothing else, the choice would change nothing.
  const canNarrow = nearby.some(isFavourite) && !nearby.every(isFavourite);
  const wanted = canNarrow && onlyFavourites ? nearby.filter(isFavourite) : nearby;

  // Decided once, so the field does not vanish while it is being used.
  const [hasChoice] = useState(options.length > 2 || nearby.length === 0);

  return (
    <>
      {hasChoice && <Select label="City" value={city} onChange={(event) => chooseCity(event.target.value)} options={options} className="mb-6 max-w-xs" />}
      {nearby.length > 0 && <Summary shows={nearby} />}
      {canNarrow && (
        <div className="mb-4">
          <Checkbox label="Only my favourite cinemas" checked={onlyFavourites} onChange={(event) => setOnlyFavourites(event.target.checked)} />
        </div>
      )}
      <div aria-live="polite">{nearby.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">This film has no showtimes in {city}. Choose another city to see where it is showing.</p>}</div>
      {nearby.length > 0 && <ShowtimeFilters shows={wanted}>{(matching) => <CinemaShowtimes shows={matching} />}</ShowtimeFilters>}
    </>
  );
}

export default function Showtimes({ movieId }) {
  const { data, error, loading, reload } = useApi(`/movies/${movieId}/shows`);

  return (
    <section id="showtimes" tabIndex={-1} aria-labelledby="showtimes-title" className="mx-auto max-w-7xl px-4 pt-14 outline-none sm:px-6">
      <h2 id="showtimes-title" className="mb-6 text-4xl">
        Showtimes
      </h2>
      {loading && <Skeleton className="h-48" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data?.items.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No showtimes are open for booking yet. Check back soon.</p>}
      {data?.items.length > 0 && <CityShowtimes shows={data.items} />}
    </section>
  );
}
