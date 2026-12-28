import { Link, useSearchParams } from 'react-router';
import Poster from '../components/movies/Poster.jsx';
import Stars from '../components/movies/Stars.jsx';
import Button from '../components/ui/Button.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { formatReleaseDate, formatRuntime, indianDate } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';

// A film that is no longer on the site has no page to link to.
function SeenFilm({ film }) {
  const path = `/movies/${film.id}`;
  return (
    <li className="flex gap-4 rounded-xl bg-midnight p-4 sm:gap-6">
      <Poster movie={film} className="w-20 shrink-0 self-start sm:w-24" />
      <div className="min-w-0 flex-1">
        <h2 className="text-3xl">
          {film.isActive ? (
            <Link to={path} className="hover:underline">
              {film.title}
            </Link>
          ) : (
            film.title
          )}
        </h2>
        <p className="mt-1 text-haze">
          {film.visits > 1 ? `Seen ${film.visits} times, last on ` : 'Seen on '}
          {formatReleaseDate(indianDate(film.lastSeen))}
        </p>
        {film.myRating && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2">
            Your rating <Stars rating={film.myRating} />
          </p>
        )}
        {!film.myRating && film.isActive && (
          <Link to={`${path}#reviews`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
            Rate <span className="sr-only">{film.title}</span>
          </Link>
        )}
      </div>
    </li>
  );
}

export default function SeenFilms() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const { data, error, loading, reload } = useApi(`/me/films?page=${page}`);

  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <title>Films you have seen | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Films you have seen</h1>
      {data?.total > 0 && (
        <p className="mt-3 text-haze">
          {data.total} {data.total === 1 ? 'film' : 'films'}, {formatRuntime(data.minutes)} in the cinema
        </p>
      )}
      <div className="mt-8">
        {loading && (
          <div role="status" className="space-y-4">
            <span className="sr-only">Loading films</span>
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        )}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.total === 0 && (
          <EmptyState title="No films yet" message="After your first show, the film appears here and you can rate it.">
            <Button to="/movies?section=now-showing">See what is showing</Button>
          </EmptyState>
        )}
        {data?.items.length > 0 && (
          <ul className="space-y-4">
            {data.items.map((film) => (
              <SeenFilm key={film.id} film={film} />
            ))}
          </ul>
        )}
        {data && <Pagination page={page} pages={data.pages} onChange={(next) => setParams({ page: next })} />}
      </div>
    </div>
  );
}
