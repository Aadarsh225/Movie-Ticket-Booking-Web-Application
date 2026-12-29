import { Link } from 'react-router';
import { formatPrice, formatShowTime } from '../../lib/format.js';
import { describeVersion } from '../../lib/formats.js';
import { useApi } from '../../lib/useApi.js';
import { useCity } from '../../lib/useCity.js';
import Poster from './Poster.jsx';

// An extra: nothing appears when no show begins soon or when they cannot be loaded.
export default function StartingSoon() {
  const [city] = useCity();
  const { data } = useApi(`/shows/soon${city && `?${new URLSearchParams({ city })}`}`);
  if (!data?.items.length) return null;
  const title = city ? `Starting soon in ${city}` : 'Starting soon';

  return (
    <section aria-label={title} className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 className="mb-6 text-4xl sm:text-5xl">{title}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((show) => (
          <li key={show.id} className="relative flex gap-4 rounded-xl bg-midnight p-4 hover:bg-velvet">
            <Poster movie={show.movie} className="w-20 shrink-0 self-start" />
            <div className="min-w-0">
              <h3 className="text-2xl">
                <Link to={`/shows/${show.id}`} className="after:absolute after:inset-0">
                  {show.movie.title}
                </Link>
              </h3>
              <p className="mt-1 text-lg font-semibold">{formatShowTime(show.startsAt)}</p>
              <p>
                {show.cinema.name}, {show.cinema.city}
              </p>
              <p className="text-sm text-haze">
                {describeVersion(show)}, from {formatPrice(Math.min(...Object.values(show.prices)))}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
