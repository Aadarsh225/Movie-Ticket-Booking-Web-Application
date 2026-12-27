import { useState } from 'react';
import { Link } from 'react-router';
import { formatPrice, formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { cityOptions, useCity } from '../../lib/useCity.js';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

function ShowtimePicker({ shows }) {
  const days = groupBy(shows, (show) => formatShowDay(show.startsAt));
  const [chosenDay, setChosenDay] = useState(null);
  const day = days.has(chosenDay) ? chosenDay : [...days.keys()][0];
  const cinemas = groupBy(days.get(day), (show) => show.cinema.id);

  return (
    <>
      <div role="group" aria-label="Choose a date" className="flex gap-2 overflow-x-auto p-1">
        {[...days.keys()].map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={label === day}
            onClick={() => setChosenDay(label)}
            className={`min-h-11 shrink-0 rounded-md px-4 font-semibold ${label === day ? 'bg-marquee text-ink' : 'bg-midnight hover:bg-velvet'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-6 space-y-4">
        {[...cinemas.values()].map((cinemaShows) => {
          const { cinema } = cinemaShows[0];
          return (
            <li key={cinema.id} className="rounded-lg bg-midnight p-5">
              <h3 className="text-3xl">{cinema.name}</h3>
              <p className="mt-1 text-haze">
                {cinema.address}, {cinema.city}
              </p>
              <ul className="mt-4 flex flex-wrap gap-3">
                {cinemaShows.map((show) => (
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
            </li>
          );
        })}
      </ul>
    </>
  );
}

function CityShowtimes({ shows }) {
  const [city, chooseCity] = useCity();
  const options = cityOptions(shows.map((show) => show.cinema.city), city);
  const nearby = city ? shows.filter((show) => show.cinema.city === city) : shows;

  // Decided once, so the field does not vanish while it is being used.
  const [hasChoice] = useState(options.length > 2 || nearby.length === 0);

  return (
    <>
      {hasChoice && <Select label="City" value={city} onChange={(event) => chooseCity(event.target.value)} options={options} className="mb-6 max-w-xs" />}
      <div aria-live="polite">{nearby.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">This film has no showtimes in {city}. Choose another city to see where it is showing.</p>}</div>
      {nearby.length > 0 && <ShowtimePicker shows={nearby} />}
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
