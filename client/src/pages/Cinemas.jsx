import { useRef, useState } from 'react';
import { Link } from 'react-router';
import Button from '../components/ui/Button.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import Input from '../components/ui/Input.jsx';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { facilities } from '../lib/facilities.js';
import { formatPrice, formatShowDay, formatShowTime } from '../lib/format.js';
import { formats } from '../lib/formats.js';
import { hasWords } from '../lib/hasWords.js';
import { useApi } from '../lib/useApi.js';
import { cityOptions, useCity } from '../lib/useCity.js';
import { favouritesFirst, useFavourites } from '../lib/useFavourites.js';
import { useListParams } from '../lib/useListParams.js';

const sorts = [
  ['', 'City and name'],
  ['films', 'Most films first'],
  ['next', 'Earliest show first'],
  ['price', 'Lowest price first'],
];

// The server lists them by city and name, and equal ones stay in that order. Without a next show or a price, a cinema comes last.
const compare = {
  films: (a, b) => b.films - a.films,
  price: (a, b) => (a.lowestPrice ?? Number.MAX_VALUE) - (b.lowestPrice ?? Number.MAX_VALUE),
  next: (a, b) => (a.nextShowAt ? Date.parse(a.nextShowAt) : Number.MAX_VALUE) - (b.nextShowAt ? Date.parse(b.nextShowAt) : Number.MAX_VALUE),
};

function CinemaList({ cinemas }) {
  const [city, chooseCity] = useCity();
  const [favourites] = useFavourites();
  const {
    values: { facility, format, sort },
    change,
  } = useListParams(['facility', 'format', 'sort']);
  const [text, setText] = useState('');
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const area = useRef(null);

  function clear() {
    setText('');
    setOnlyFavourites(false);
    chooseCity('');
    change({ facility: '', format: '' });
    // The button goes, so the focus needs another place.
    area.current.querySelector('select, input').focus();
  }

  const isFavourite = (cinema) => favourites.includes(cinema.id);
  // Without a favourite, or with nothing else, the choice would change nothing.
  const canNarrow = cinemas.some(isFavourite) && !cinemas.every(isFavourite);
  const matching = cinemas.filter((cinema) => hasWords(`${cinema.name} ${cinema.address}`, text) && (!onlyFavourites || isFavourite(cinema)) && (!city || cinema.city === city) && (!facility || cinema.facilities.includes(facility)) && (!format || cinema.formats.includes(format)));
  const nearby = favouritesFirst(compare[sort] ? matching.toSorted(compare[sort]) : matching, favourites);
  // Only what at least one cinema has.
  const offered = Object.entries(facilities).filter(([name]) => cinemas.some((cinema) => cinema.facilities.includes(name)));

  // A format from the address stays visible, also when no cinema shows it now.
  const shownFormats = formats.filter((name) => name === format || cinemas.some((cinema) => cinema.formats.includes(name)));

  return (
    <>
      <div ref={area} className="mb-8 grid max-w-2xl gap-4 sm:grid-cols-2">
        {cinemas.length > 1 && <Input label="Name or address" type="search" maxLength={100} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="sm:col-span-2" />}
        <Select label="City" value={city} onChange={(event) => chooseCity(event.target.value)} options={cityOptions(cinemas.map((cinema) => cinema.city), city)} />
        {offered.length > 0 && <Select label="Facility" value={facility} onChange={(event) => change({ facility: event.target.value })} options={[['', 'Any facility'], ...offered]} />}
        {(shownFormats.length > 1 || format) && <Select label="Format" value={format} onChange={(event) => change({ format: event.target.value })} options={[['', 'Any format'], ...shownFormats.map((name) => [name, name])]} />}
        {cinemas.length > 1 && <Select label="Sort by" value={sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} />}
        {canNarrow && <Checkbox label="Only my favourite cinemas" checked={onlyFavourites} onChange={(event) => setOnlyFavourites(event.target.checked)} />}
        {(text || city || facility || format || onlyFavourites) && (
          <Button variant="quiet" className="justify-self-start sm:col-span-2" onClick={clear}>
            Clear these choices
          </Button>
        )}
      </div>
      <div aria-live="polite">{nearby.length === 0 && <p className="text-haze">{onlyFavourites ? 'None of your favourite cinemas matches. Change your choices, or look at all cinemas.' : text.trim() ? 'No cinema matches. Try fewer words, or another city or facility.' : format ? 'No cinema matches. Choose another city, facility or format.' : facility ? 'No cinema matches. Choose another city or facility.' : `There is no cinema in ${city}. Choose another city.`}</p>}</div>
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
            <p className="mt-2">{cinema.films > 0 ? `${cinema.films} ${cinema.films === 1 ? 'film' : 'films'} showing` : 'No showtimes yet'}</p>
            {cinema.lowestPrice != null && <p>Tickets from {formatPrice(cinema.lowestPrice)}</p>}
            {cinema.nextShowAt && (
              <p className="text-haze">
                Next show {formatShowDay(cinema.nextShowAt)}, {formatShowTime(cinema.nextShowAt)}
              </p>
            )}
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
