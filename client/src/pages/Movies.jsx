import { useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import MovieSearchField from '../components/movies/MovieSearchField.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import Button from '../components/ui/Button.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import Input from '../components/ui/Input.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import QuickDates from '../components/ui/QuickDates.jsx';
import Select from '../components/ui/Select.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useUser } from '../context/user-context.js';
import { api } from '../lib/api.js';
import { facilities } from '../lib/facilities.js';
import { formatLanguage, indianDate } from '../lib/format.js';
import { formats } from '../lib/formats.js';
import { useApi } from '../lib/useApi.js';
import { useSubmit } from '../lib/useSubmit.js';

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
  ['viewers', 'Best reviewed by viewers'],
  ['wanted', 'Most wanted by others'],
  ['newest', 'Newest first'],
  ['soonest', 'Oldest first'],
  ['title', 'Title A to Z'],
  ['shortest', 'Shortest first'],
  ['longest', 'Longest first'],
];

const ages = [
  ['', 'Any age rating'],
  ['all', 'All ages'],
  ['7', 'Age 7 and over'],
  ['13', 'Age 13 and over'],
  ['16', 'Age 16 and over'],
];

const ratings = [
  ['', 'Any rating'],
  ['6', '6 and over'],
  ['7', '7 and over'],
  ['8', '8 and over'],
];

const lengths = [
  ['', 'Any length'],
  ['90', 'Up to 90 minutes'],
  ['120', 'Up to 2 hours'],
  ['long', 'Over 2 hours'],
];

const filterNames = ['q', 'person', 'section', 'date', 'city', 'format', 'subtitles', 'facility', 'genre', 'language', 'age', 'length', 'year', 'rated', 'trailer', 'unseen', 'sort'];

const DAY = 24 * 60 * 60 * 1000;

// The last page the server gives.
const MAX_PAGE = 1000;

// One film of all that match, also of those on other pages.
function Surprise({ query, total }) {
  const navigate = useNavigate();
  const { busy, error, submit } = useSubmit();

  async function choose() {
    const params = new URLSearchParams(query);
    params.set('limit', 1);
    params.set('page', 1 + Math.floor(Math.random() * Math.min(total, MAX_PAGE)));
    const found = await submit(() => api.get(`/movies?${params}`));
    if (found?.items.length) navigate(`/movies/${found.items[0].id}`);
  }

  return (
    <div>
      <Button variant="secondary" loading={busy} onClick={choose}>
        Choose a film for me
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-blush">
          {error.message}
        </p>
      )}
    </div>
  );
}

// A filter from a shared link stays visible even if no movie has it any more.
const withCurrent = (values, current) => (current && !values.includes(current) ? [...values, current] : values);

export default function Movies() {
  // The address holds every filter, so refresh, back and shared links all work.
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(filterNames.map((name) => [name, params.get(name) ?? '']));
  const { status } = useUser();
  // Nobody knows what a visitor has seen, so a shared link lists every film.
  if (status !== 'ready') filters.unseen = '';
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);

  const query = new URLSearchParams({ page });
  for (const name of filterNames) if (filters[name]) query.set(name, filters[name]);

  const isFiltered = filterNames.some((name) => name !== 'sort' && filters[name]);
  // Friends begin at the first page.
  const shared = new URLSearchParams(query);
  shared.delete('page');

  const { data, error, loading, reload } = useApi(`/movies?${query}`);
  const { data: choices } = useApi('/movies/filters');
  const heading = useRef(null);
  const now = new Date();
  const [today, tomorrow] = [indianDate(now), indianDate(new Date(now.getTime() + DAY))];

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
        <Input label="Showing on" type="date" min={today} {...field('date')} />
        <Select label="Showing in" options={[['', 'Any city'], ...withCurrent(choices?.cities ?? [], filters.city).map((city) => [city, city])]} {...field('city')} />
        <Select label="Format" options={[['', 'Any format'], ...formats.map((format) => [format, format])]} {...field('format')} />
        {(choices?.subtitles?.length > 0 || filters.subtitles) && <Select label="Subtitles" options={[['', 'With or without'], ...withCurrent(choices?.subtitles ?? [], filters.subtitles).map((code) => [code, formatLanguage(code)])]} {...field('subtitles')} />}
        <Select label="Cinema with" options={[['', 'Anything'], ...Object.entries(facilities)]} {...field('facility')} />
        <Select label="Genre" options={[['', 'Any genre'], ...withCurrent(choices?.genres ?? [], filters.genre).map((genre) => [genre, genre])]} {...field('genre')} />
        <Select
          label="Language"
          options={[['', 'Any language'], ...withCurrent(choices?.languages ?? [], filters.language).map((code) => [code, formatLanguage(code)])]}
          {...field('language')}
        />
        <Select label="Suitable for" options={ages} {...field('age')} />
        <Select label="Length" options={lengths} {...field('length')} />
        {(choices?.years?.length > 1 || filters.year) && <Select label="Came out in" options={[['', 'Any year'], ...withCurrent((choices?.years ?? []).map(String), filters.year).map((year) => [year, year])]} {...field('year')} />}
        <Select label="Rating" options={ratings} {...field('rated')} />
        <Checkbox label="Only films with a trailer" checked={filters.trailer === 'true'} onChange={(event) => change('trailer', event.target.checked ? 'true' : '')} />
        {status === 'ready' && <Checkbox label="Only films I have not seen" checked={filters.unseen === 'true'} onChange={(event) => change('unseen', event.target.checked ? 'true' : '')} />}
        <Select label="Sort by" options={sorts} {...field('sort')} value={filters.sort || 'popular'} />
        {isFiltered && (
          <Button variant="secondary" className="justify-self-start" onClick={clear}>
            Clear all filters
          </Button>
        )}
      </div>
      <QuickDates choices={[['Showing today', today, today], ['Showing tomorrow', tomorrow, tomorrow]]} from={filters.date} to={filters.date} onChoose={({ from }) => change('date', from)} />

      {filters.age && <p className="mt-6 text-haze">Films without a known age rating are not listed.</p>}

      <div className="mt-10">
        {loading && <MovieCardsLoading count={10} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data && data.items.length === 0 && <EmptyState title="No movies found" message="Try a different title or fewer filters." />}
        {data && data.items.length > 0 && (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p role="status" className="text-haze">
                {data.total === 1 ? '1 movie' : `${data.total} movies`}
              </p>
              <div className="flex flex-wrap items-start gap-3">
                {isFiltered && <ShareButton label="Share this list" title="Movies" url={`${window.location.origin}/movies?${shared}`} />}
                {data.total > 1 && <Surprise query={query} total={data.total} />}
              </div>
            </div>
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
