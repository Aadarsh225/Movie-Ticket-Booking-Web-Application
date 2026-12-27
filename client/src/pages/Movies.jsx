import { useSearchParams } from 'react-router';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import Button from '../components/ui/Button.jsx';
import Input from '../components/ui/Input.jsx';
import Select from '../components/ui/Select.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { formatLanguage } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';

const sections = [
  ['', 'All movies'],
  ['now-showing', 'Now showing'],
  ['upcoming', 'Upcoming'],
  ['featured', 'Featured'],
];

const sorts = [
  ['popular', 'Most popular'],
  ['newest', 'Newest first'],
  ['soonest', 'Oldest first'],
  ['title', 'Title A to Z'],
];

const filterNames = ['q', 'section', 'genre', 'language', 'sort'];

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

  function change(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next);
  }

  function search(event) {
    event.preventDefault();
    change('q', new FormData(event.currentTarget).get('q').trim());
  }

  const select = (name) => ({ value: filters[name], onChange: (event) => change(name, event.target.value) });

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Movies | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Movies</h1>

      <div className="mt-8 grid grid-cols-2 items-end gap-4 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
        {/* The key resets the box when the address changes, for example with the back button. */}
        <form key={filters.q} role="search" onSubmit={search} className="col-span-2 flex items-end gap-2 lg:col-span-1">
          <Input label="Movie title" name="q" type="search" maxLength={100} defaultValue={filters.q} className="min-w-0 flex-1" />
          <Button type="submit">Search</Button>
        </form>
        <Select label="Show" options={sections} {...select('section')} />
        <Select label="Genre" options={[['', 'Any genre'], ...withCurrent(choices?.genres ?? [], filters.genre).map((genre) => [genre, genre])]} {...select('genre')} />
        <Select
          label="Language"
          options={[['', 'Any language'], ...withCurrent(choices?.languages ?? [], filters.language).map((code) => [code, formatLanguage(code)])]}
          {...select('language')}
        />
        <Select label="Sort by" options={sorts} {...select('sort')} value={filters.sort || 'popular'} />
      </div>

      <div className="mt-10">
        {loading && <MovieCardsLoading count={10} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data && data.items.length === 0 && (
          <EmptyState title="No movies found" message="Try a different title or fewer filters.">
            <Button variant="secondary" onClick={() => setParams({})}>
              Clear all filters
            </Button>
          </EmptyState>
        )}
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
            {data.pages > 1 && (
              <nav aria-label="Pages" className="mt-12 flex items-center justify-center gap-4">
                <Button variant="secondary" disabled={page === 1} onClick={() => change('page', String(page - 1))}>
                  Previous
                </Button>
                <span>
                  Page {page} of {data.pages}
                </span>
                <Button variant="secondary" disabled={page >= data.pages} onClick={() => change('page', String(page + 1))}>
                  Next
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
