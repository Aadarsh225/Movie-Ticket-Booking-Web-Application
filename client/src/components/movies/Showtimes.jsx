import { useState } from 'react';
import { Link } from 'react-router';
import { formatLanguage } from '../../lib/format.js';
import { groupBy } from '../../lib/groupBy.js';
import { useApi } from '../../lib/useApi.js';
import { cityOptions, useCity } from '../../lib/useCity.js';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';
import ShowsByDay from './ShowsByDay.jsx';
import ShowtimeLinks from './ShowtimeLinks.jsx';

function CinemaShowtimes({ shows }) {
  return (
    <ShowsByDay shows={shows}>
      {(dayShows) => (
        <ul className="mt-6 space-y-4">
          {[...groupBy(dayShows, (show) => show.cinema.id).values()].map((cinemaShows) => {
            const { cinema } = cinemaShows[0];
            return (
              <li key={cinema.id} className="rounded-lg bg-midnight p-5">
                <h3 className="text-3xl">
                  <Link to={`/cinemas/${cinema.id}`} className="hover:underline">
                    {cinema.name}
                  </Link>
                </h3>
                <p className="mt-1 text-haze">
                  {cinema.address}, {cinema.city}
                </p>
                <ShowtimeLinks shows={cinemaShows} />
              </li>
            );
          })}
        </ul>
      )}
    </ShowsByDay>
  );
}

const fields = [
  { name: 'language', label: 'Language', any: 'Any language', format: formatLanguage },
  { name: 'format', label: 'Format', any: 'Any format', format: (value) => value },
];

// Narrows the showtimes to a language and format. A field appears only when there is something to choose.
function VersionShowtimes({ shows }) {
  const [chosen, setChosen] = useState({});
  const choices = fields.map((field) => {
    const values = [...new Set(shows.map((show) => show[field.name]))].sort();
    // A choice from another city does not count when it is not possible here.
    return { ...field, values, value: values.includes(chosen[field.name]) ? chosen[field.name] : '' };
  });
  const matching = shows.filter((show) => choices.every(({ name, value }) => !value || show[name] === value));

  return (
    <>
      <div className="flex flex-wrap gap-x-4">
        {choices
          .filter(({ values }) => values.length > 1)
          .map(({ name, label, any, format, values, value }) => (
            <Select key={name} label={label} value={value} onChange={(event) => setChosen({ ...chosen, [name]: event.target.value })} options={[['', any], ...values.map((option) => [option, format(option)])]} className="mb-6 w-full max-w-xs sm:w-56" />
          ))}
      </div>
      <div aria-live="polite">{matching.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No showtime has this language and format together. Change one of them.</p>}</div>
      {matching.length > 0 && <CinemaShowtimes shows={matching} />}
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
      {nearby.length > 0 && <VersionShowtimes shows={nearby} />}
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
