import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import HomeBookings from '../components/bookings/HomeBookings.jsx';
import Offers from '../components/bookings/Offers.jsx';
import CopyButton from '../components/ui/CopyButton.jsx';
import LatestReviews from '../components/movies/LatestReviews.jsx';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import MovieSearchField from '../components/movies/MovieSearchField.jsx';
import PickedForYou from '../components/movies/PickedForYou.jsx';
import RateReminder from '../components/movies/RateReminder.jsx';
import RecentMovies from '../components/movies/RecentMovies.jsx';
import Rating from '../components/movies/Rating.jsx';
import StartingSoon from '../components/movies/StartingSoon.jsx';
import Button from '../components/ui/Button.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateMessage.jsx';
import { useUser } from '../context/user-context.js';
import { formatRuntime, formatShowDay, indianDate } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';

function Welcome() {
  return (
    <section className="projection-screen bg-velvet px-4 pt-20 pb-28 text-center sm:pt-28 sm:pb-36">
      <h1 className="mx-auto max-w-4xl text-6xl font-extrabold sm:text-8xl">The best seat is still free</h1>
      <p className="mx-auto mt-5 max-w-xl text-lg text-haze">Find a film, choose exactly where you sit and book your tickets.</p>
    </section>
  );
}

function Hero() {
  const { data, loading } = useApi('/movies?section=featured&limit=4');
  const [chosen, setChosen] = useState(0);

  if (loading) return <Skeleton className="projection-screen h-[34rem] rounded-t-none" />;
  // Featured movies are optional, so a failure here falls back to the plain welcome.
  if (!data?.items.length) return <Welcome />;

  const movies = data.items;
  const movie = movies[chosen];

  return (
    <section aria-label="Featured movies" className="projection-screen relative isolate flex min-h-[34rem] flex-col justify-end overflow-hidden bg-velvet">
      {movie.backdropUrl && <img src={movie.backdropUrl} alt="" className="absolute inset-0 -z-20 size-full object-cover" />}
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-midnight via-midnight/80 to-midnight/20" />
      <div className="mx-auto w-full max-w-7xl px-4 pt-32 pb-16 sm:px-6">
        <div aria-live="polite">
          <h1 className="max-w-4xl text-6xl font-extrabold sm:text-8xl">{movie.title}</h1>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-lg">
            <Rating value={movie.rating} />
            <span>{formatRuntime(movie.runtime)}</span>
            <span>{movie.genres.join(', ')}</span>
          </p>
          <p className="mt-4 line-clamp-3 max-w-prose">{movie.overview}</p>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-6">
          <Button to={`/movies/${movie.id}`}>View movie</Button>
          {movies.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a featured movie">
              {movies.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={index === chosen}
                  onClick={() => setChosen(index)}
                  className={`min-h-11 rounded-md px-3 font-medium ${index === chosen ? 'bg-marquee text-ink' : 'bg-ink/70 text-screen hover:bg-velvet'}`}
                >
                  {item.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Search() {
  const navigate = useNavigate();

  function search(event) {
    event.preventDefault();
    const q = new FormData(event.currentTarget).get('q').trim();
    navigate(q ? `/movies?${new URLSearchParams({ q })}` : '/movies');
  }

  return (
    <form role="search" onSubmit={search} className="mx-auto mt-10 flex max-w-2xl items-end gap-2 px-4 sm:px-6">
      <MovieSearchField label="Search for a movie or actor" />
      <Button type="submit">Search</Button>
    </form>
  );
}

const DAY = 24 * 60 * 60 * 1000;

// The next seven days in cinema time, each leading to the films of that day.
function Days() {
  const now = new Date();
  const days = Array.from({ length: 7 }, (_, index) => new Date(now.getTime() + index * DAY));
  return (
    <nav aria-label="Films by day" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <ul className="flex flex-wrap justify-center gap-2">
        {days.map((day, index) => (
          <li key={index}>
            <Link to={`/movies?date=${indianDate(day)}`} className="flex min-h-11 items-center rounded-md bg-midnight px-4 font-semibold hover:bg-velvet">
              {['Today', 'Tomorrow'][index] ?? formatShowDay(day)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// Without an `empty` message the section only appears once it has films.
function MovieSection({ title, query, empty }) {
  const { data, error, loading, reload } = useApi(`/movies?${query}&limit=5`);
  if (!empty && !data?.items.length) return null;

  return (
    <section aria-label={title} className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <h2 className="text-4xl sm:text-5xl">{title}</h2>
        {data?.total > 5 && (
          <Link to={`/movies?${query}`} className="flex min-h-11 items-center font-semibold text-marquee hover:underline">
            See all {data.total}
            <span className="sr-only">, {title}</span>
          </Link>
        )}
      </div>
      {loading && <MovieCardsLoading count={5} />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data?.items.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">{empty}</p>}
      {data?.items.length > 0 && (
        <div className={movieGrid}>
          {data.items.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function Home() {
  const { status } = useUser();
  return (
    <>
      <title>Movie Ticket Booking</title>
      <Hero />
      {status === 'ready' && <HomeBookings />}
      {status === 'ready' && <RateReminder />}
      <Search />
      <Days />
      <StartingSoon />
      <Offers title="Offers" action={(code) => <CopyButton text={code} />} className="mx-auto max-w-7xl px-4 pt-14 sm:px-6" />
      <MovieSection title="Now showing" query="section=now-showing" empty="No showtimes are open for booking yet. Check back soon." />
      {status === 'ready' && <PickedForYou />}
      <RecentMovies />
      <MovieSection title="Best sellers this week" query="section=best-sellers" />
      <MovieSection title="Upcoming" query="section=upcoming&sort=soonest" empty="No upcoming releases have been announced." />
      <MovieSection title="Popular" query="sort=popular" empty="No movies have been added yet." />
      <LatestReviews />
    </>
  );
}
