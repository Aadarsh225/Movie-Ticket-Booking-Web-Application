import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import Button from '../components/ui/Button.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import Select from '../components/ui/Select.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useApi } from '../lib/useApi.js';
import { useListParams } from '../lib/useListParams.js';

const sorts = [
  ['', 'Saved last first'],
  ['rating', 'Best rated first'],
  ['title', 'Title A to Z'],
];

export default function Watchlist() {
  const { values, page, query, change, goTo } = useListParams(['bookable', 'sort']);
  const { data, error, loading, reload } = useApi(`/watchlist?${query}`);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Watchlist | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Watchlist</h1>
      <p className="mt-3 max-w-prose text-haze">Save a film before its showtimes are out, and you get an email when booking opens.</p>
      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
        <Select label="Sort by" value={values.sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} />
        <Checkbox label="Only films I can book now" checked={values.bookable === 'true'} onChange={(event) => change({ bookable: event.target.checked ? 'true' : '' })} />
      </div>
      <div className="mt-6">
        {loading && <MovieCardsLoading count={5} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.items.length === 0 && values.bookable && <p className="text-haze">None of your saved films can be booked right now.</p>}
        {data?.items.length === 0 && !values.bookable && (
          <EmptyState title="Nothing saved yet" message="Open a movie and choose “Add to watchlist” to find it here later.">
            <Button to="/movies">Browse movies</Button>
          </EmptyState>
        )}
        {data?.items.length > 0 && (
          <>
            <h2 className="sr-only">Saved movies</h2>
            <div className={movieGrid}>
              {data.items.map((movie) => (
                <MovieCard key={movie.id} movie={movie} />
              ))}
            </div>
            <Pagination page={page} pages={data.pages} onChange={goTo} />
          </>
        )}
      </div>
    </div>
  );
}
