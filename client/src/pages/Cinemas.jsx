import { Link } from 'react-router';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { facilities } from '../lib/facilities.js';
import { useApi } from '../lib/useApi.js';
import { cityOptions, useCity } from '../lib/useCity.js';
import { favouritesFirst, useFavourites } from '../lib/useFavourites.js';

function CinemaList({ cinemas }) {
  const [city, chooseCity] = useCity();
  const [favourites] = useFavourites();
  const nearby = favouritesFirst(city ? cinemas.filter((cinema) => cinema.city === city) : cinemas, favourites);

  return (
    <>
      <Select label="City" value={city} onChange={(event) => chooseCity(event.target.value)} options={cityOptions(cinemas.map((cinema) => cinema.city), city)} className="mb-8 max-w-xs" />
      <div aria-live="polite">{nearby.length === 0 && <p className="text-haze">There is no cinema in {city}. Choose another city.</p>}</div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {nearby.map((cinema) => (
          <li key={cinema.id} className="relative rounded-lg bg-midnight p-5 hover:bg-velvet">
            <h2 className="text-3xl">
              <Link to={`/cinemas/${cinema.id}`} className="after:absolute after:inset-0">
                {cinema.name}
              </Link>
            </h2>
            {favourites.includes(cinema.id) && <p className="font-semibold text-marquee">Favourite</p>}
            <p className="mt-1 text-haze">
              {cinema.address}, {cinema.city}
            </p>
            {cinema.facilities.length > 0 && <p className="mt-2 text-sm">{cinema.facilities.map((name) => facilities[name]).join(', ')}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Cinemas() {
  const { data, error, loading, reload } = useApi('/cinemas');

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Cinemas | Movie Ticket Booking</title>
      <h1 className="mb-8 text-5xl font-extrabold sm:text-6xl">Cinemas</h1>
      {loading && (
        <div role="status">
          <span className="sr-only">Loading cinemas</span>
          <Skeleton className="h-48" />
        </div>
      )}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data?.items.length === 0 && <EmptyState title="No cinemas are open yet" message="Check back soon." />}
      {data?.items.length > 0 && <CinemaList cinemas={data.items} />}
    </div>
  );
}
