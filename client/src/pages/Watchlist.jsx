import { useSearchParams } from 'react-router';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import Button from '../components/ui/Button.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useApi } from '../lib/useApi.js';

export default function Watchlist() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const { data, error, loading, reload } = useApi(`/watchlist?page=${page}`);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Watchlist | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Watchlist</h1>
      <p className="mt-3 max-w-prose text-haze">Save a film before its showtimes are out, and you get an email when booking opens.</p>
      <div className="mt-10">
        {loading && <MovieCardsLoading count={5} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.items.length === 0 && (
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
            <Pagination page={page} pages={data.pages} onChange={(next) => setParams({ page: next })} />
          </>
        )}
      </div>
    </div>
  );
}
