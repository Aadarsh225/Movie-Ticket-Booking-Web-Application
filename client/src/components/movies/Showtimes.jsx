import { useState } from 'react';
import { Link } from 'react-router';
import { formatLanguage, timeOfDay } from '../../lib/format.js';
import { groupBy } from '../../lib/groupBy.js';
import { useApi } from '../../lib/useApi.js';
import { cityOptions, useCity } from '../../lib/useCity.js';
import { favouritesFirst, useFavourites } from '../../lib/useFavourites.js';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';
import ShowsByDay from './ShowsByDay.jsx';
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

const times = { morning: 'Morning, before 12', afternoon: 'Afternoon, 12 to 5', evening: 'Evening, 5 to 9', night: 'Night, after 9' };
const timeOrder = Object.keys(times);

const fields = [
  { name: 'time', label: 'Time of day', any: 'Any time', read: (show) => timeOfDay(show.startsAt), format: (value) => times[value], compare: (a, b) => timeOrder.indexOf(a) - timeOrder.indexOf(b) },
  { name: 'language', label: 'Language', any: 'Any language', read: (show) => show.language, format: formatLanguage },
  { name: 'format', label: 'Format', any: 'Any format', read: (show) => show.format, format: (value) => value },
];

// As many as one booking can have.
const MOST_SEATS = 10;
const freeSeats = (show) => show.seatCount - show.takenSeats;
const seatOptions = [['', 'Any number'], ...Array.from({ length: MOST_SEATS - 1 }, (_, index) => [String(index + 2), `At least ${index + 2}`])];

// Narrows the showtimes to a time of day, language, format and number of free seats. A field appears only when there is something to choose.
function ChosenShowtimes({ shows }) {
  const [chosen, setChosen] = useState({});
  const choices = fields.map((field) => {
    const values = [...new Set(shows.map(field.read))].sort(field.compare);
    // A choice from another city does not count when it is not possible here.
    return { ...field, values, value: values.includes(chosen[field.name]) ? chosen[field.name] : '' };
  });
  const isScarce = shows.some((show) => freeSeats(show) < MOST_SEATS);
  const needed = isScarce ? Number(chosen.seats ?? 0) : 0;
  const matching = shows.filter((show) => freeSeats(show) >= needed && choices.every(({ read, value }) => !value || read(show) === value));

  return (
    <>
      <div className="flex flex-wrap gap-x-4">
        {choices
          .filter(({ values }) => values.length > 1)
          .map(({ name, label, any, format, values, value }) => (
            <Select key={name} label={label} value={value} onChange={(event) => setChosen({ ...chosen, [name]: event.target.value })} options={[['', any], ...values.map((option) => [option, format(option)])]} className="mb-6 w-full max-w-xs sm:w-56" />
          ))}
        {isScarce && <Select label="Free seats" value={chosen.seats ?? ''} onChange={(event) => setChosen({ ...chosen, seats: event.target.value })} options={seatOptions} className="mb-6 w-full max-w-xs sm:w-56" />}
      </div>
      <div aria-live="polite">{matching.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No showtime matches all of these choices. Change one of them.</p>}</div>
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
      {nearby.length > 0 && <ChosenShowtimes shows={nearby} />}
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
