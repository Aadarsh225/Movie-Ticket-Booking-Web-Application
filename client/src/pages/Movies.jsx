import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import MovieSearchField from '../components/movies/MovieSearchField.jsx';
import Button from '../components/ui/Button.jsx';
import Input from '../components/ui/Input.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import Select from '../components/ui/Select.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { formatLanguage, indianDate } from '../lib/format.js';
import { formats } from '../lib/formats.js';
import { useApi } from '../lib/useApi.js';

const sections = [
  ['', 'All movies'],
  ['now-showing', 'Now showing'],
  ['best-sellers', 'Best sellers this week'],
  ['last-chance', 'Last chance, ending within 3 days'],
  ['upcoming', 'Upcoming'],
  ['featured', 'Featured'],
];

const sorts = [
  ['popular', 'Most popular'],
  ['rating', 'Best rated'],
  ['newest', 'Newest first'],
  ['soonest', 'Oldest first'],
  ['title', 'Title A to Z'],
  ['shortest', 'Shortest first'],
];

const ages = [
  ['', 'Any age rating'],
  ['all', 'All ages'],
  ['7', 'Age 7 and over'],
  ['13', 'Age 13 and over'],
  ['16', 'Age 16 and over'],
];

const lengths = [
  ['', 'Any length'],
  ['90', 'Up to 90 minutes'],
  ['120', 'Up to 2 hours'],
  ['long', 'Over 2 hours'],
];

const filterNames = ['q', 'person', 'section', 'date', 'city', 'format', 'genre', 'language', 'age', 'length', 'sort'];

// A filter from a shared link stays visible even if no movie has it any more.
const withCurrent = (values, current) => (current && !values.includes(current) ? [...values, current] : values);

export default function Movies() {
  // The address holds every filter, so refresh, back and shared links all work.
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(filterNames.map((name) => [name, params.get(name) ?? '']));
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);

  const query = new URLSearchParams({ page });
  for (const name of filterNames) if (filters[name]) query.set(name, filters[name]);

  const { data, error, loading, reload } = useApi(`/movies?${query}`);
  const { data: choices } = useApi('/movies/filters');
  const heading = useRef(null);

  function change(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next);
  }

  // The order is not a filter, so it stays.
  function clear() {
    setParams(filters.sort ? { sort: filters.sort } : {});
    // The button goes, so the focus needs another place.
    heading.current.focus();
  }

  function search(event) {
    event.preventDefault();
    change('q', new FormData(event.currentTarget).get('q').trim());
  }

  const field = (name) => ({ value: filters[name], onChange: (event) => change(name, event.target.value) });

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Movies | Movie Ticket Booking</title>
      <h1 ref={heading} tabIndex={-1} className="text-5xl font-extrabold outline-none sm:text-6xl">
        Movies
      </h1>

      {filters.person && (
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="text-xl">
            With <strong>{filters.person}</strong>
          </p>
          <Button variant="secondary" onClick={() => change('person', '')}>
            Show films with anyone
          </Button>
        </div>
      )}

      <div className="mt-8 grid grid-cols-2 items-end gap-4 lg:grid-cols-4">
        {/* The key resets the box when the address changes, for example with the back button. */}
        <form key={filters.q} role="search" onSubmit={search} className="col-span-full flex max-w-2xl items-end gap-2">
          <MovieSearchField label="Movie or actor" defaultValue={filters.q} />
          <Button type="submit">Search</Button>
        </form>
        <Select label="Show" options={sections} {...field('section')} />
        <Input label="Showing on" type="date" min={indianDate(new Date())} {...field('date')} />
        <Select label="Showing in" options={[['', 'Any city'], ...withCurrent(choices?.cities ?? [], filters.city).map((city) => [city, city])]} {...field('city')} />
        <Select label="Format" options={[['', 'Any format'], ...formats.map((format) => [format, format])]} {...field('format')} />
        <Select label="Genre" options={[['', 'Any genre'], ...withCurrent(choices?.genres ?? [], filters.genre).map((genre) => [genre, genre])]} {...field('genre')} />
        <Select
          label="Language"
          options={[['', 'Any language'], ...withCurrent(choices?.languages ?? [], filters.language).map((code) => [code, formatLanguage(code)])]}
          {...field('language')}
        />
        <Select label="Suitable for" options={ages} {...field('age')} />
        <Select label="Length" options={lengths} {...field('length')} />
        <Select label="Sort by" options={sorts} {...field('sort')} value={filters.sort || 'popular'} />
        {filterNames.some((name) => name !== 'sort' && filters[name]) && (
          <Button variant="secondary" className="justify-self-start" onClick={clear}>
            Clear all filters
          </Button>
        )}
      </div>

      {filters.age && <p className="mt-6 text-haze">Films without a known age rating are not listed.</p>}

      <div className="mt-10">
        {loading && <MovieCardsLoading count={10} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data && data.items.length === 0 && <EmptyState title="No movies found" message="Try a different title or fewer filters." />}
        {data && data.items.length > 0 && (
          <>
            <p role="status" className="mb-5 text-haze">
              {data.total === 1 ? '1 movie' : `${data.total} movies`}
            </p>
            <h2 className="sr-only">Results</h2>
            <div className={movieGrid}>
              {data.items.map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
            <Pagination page={page} pages={data.pages} onChange={(next) => change('page', String(next))} />
          </>
        )}
      </div>
    </div>
  );
}
