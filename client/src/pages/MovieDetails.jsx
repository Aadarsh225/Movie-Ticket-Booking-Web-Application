import { Fragment, useEffect } from 'react';
import { Link, useParams } from 'react-router';
import TicketsForFilm from '../components/bookings/TicketsForFilm.jsx';
import Poster from '../components/movies/Poster.jsx';
import Rating from '../components/movies/Rating.jsx';
import RelatedMovies from '../components/movies/RelatedMovies.jsx';
import Reviews from '../components/movies/Reviews.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import Showtimes from '../components/movies/Showtimes.jsx';
import WatchlistButton from '../components/movies/WatchlistButton.jsx';
import Button from '../components/ui/Button.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useUser } from '../context/user-context.js';
import { releaseFile } from '../lib/calendar.js';
import { certificates } from '../lib/certificates.js';
import { saveFile } from '../lib/download.js';
import { daysAway, formatLanguage, formatReleaseDate, formatRuntime, formatShowDay, formatShowTime, indianDate } from '../lib/format.js';
import { forgetMovie, rememberMovie } from '../lib/recentMovies.js';
import { useApi } from '../lib/useApi.js';

function Loading() {
  return (
    <div role="status" className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-12 sm:px-6 md:flex-row">
      <span className="sr-only">Loading the movie</span>
      <Skeleton className="aspect-2/3 w-48 md:w-72" />
      <div className="flex-1 space-y-4">
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-32" />
      </div>
    </div>
  );
}

// Leads to every film with the same genre or language.
function FilterLink({ name, value, children = value }) {
  return (
    <Link to={`/movies?${new URLSearchParams({ [name]: value })}`} className="underline decoration-seam underline-offset-4 hover:decoration-current">
      {children}
    </Link>
  );
}

function Cast({ people }) {
  return (
    <section aria-labelledby="cast" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 id="cast" className="text-4xl">
        Cast
      </h2>
      <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
        {people.map(({ name, character, imageUrl }, index) => (
          <li key={index} className="flex items-center gap-3">
            {imageUrl ? (
              <img src={imageUrl} alt="" loading="lazy" className="size-14 shrink-0 rounded-full bg-velvet object-cover" />
            ) : (
              <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-velvet font-display text-2xl text-haze">
                {name.charAt(0)}
              </span>
            )}
            <div className="min-w-0">
              <Link to={`/movies?${new URLSearchParams({ person: name })}`} className="font-semibold underline-offset-4 hover:underline">
                {name}
              </Link>
              {character && <p className="text-sm text-haze">{character}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Focus moves too, so keyboard users continue from the showtimes.
function showShowtimes() {
  const section = document.getElementById('showtimes');
  section.scrollIntoView({ behavior: 'smooth' });
  section.focus({ preventScroll: true });
}

export default function MovieDetails() {
  const { id } = useParams();
  const { status } = useUser();
  const { data: movie, error, loading, reload } = useApi(`/movies/${encodeURIComponent(id)}`);

  const isGone = error?.status === 404;
  useEffect(() => {
    if (movie) rememberMovie(movie);
    if (isGone) forgetMovie(id);
  }, [movie, isGone, id]);

  if (loading) return <Loading />;
  if (isGone || error?.status === 400) {
    return (
      <EmptyState page title="Movie not found" message="It may no longer be showing.">
        <Button to="/movies">Browse movies</Button>
      </EmptyState>
    );
  }
  if (error) return <ErrorState page message={error.message} onRetry={reload} />;

  // Plain calendar days, so they can be compared as text.
  const isOut = movie.releaseDate <= indianDate(new Date());
  const facts = [
    [isOut ? 'Released' : 'Comes out', `${formatReleaseDate(movie.releaseDate)}${isOut ? '' : ` (${daysAway(`${movie.releaseDate}T00:00:00+05:30`)})`}`],
    ['Duration', formatRuntime(movie.runtime)],
    ['Language', <FilterLink name="language" value={movie.language}>{formatLanguage(movie.language)}</FilterLink>],
    [
      'Genre',
      movie.genres.length > 0 &&
        movie.genres.map((genre, index) => (
          <Fragment key={genre}>
            {index > 0 && ', '}
            <FilterLink name="genre" value={genre} />
          </Fragment>
        )),
    ],
    // One person may be the visitor.
    ['On the watchlist of', movie.savedBy > 1 && `${movie.savedBy} people`],
    ['Age rating', movie.certificate && `${movie.certificate}, ${certificates[movie.certificate]}`],
  ].filter(([, value]) => value);

  return (
    <article>
      <title>{`${movie.title} | Movie Ticket Booking`}</title>
      <div className="projection-screen relative isolate overflow-hidden bg-midnight">
        {movie.backdropUrl && (
          <>
            <img src={movie.backdropUrl} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-midnight/85" />
          </>
        )}
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 pt-10 pb-20 sm:px-6 md:flex-row md:items-end">
          <Poster movie={movie} className="w-48 shrink-0 md:w-72" />
          <div className="max-w-3xl">
            <h1 className="text-5xl font-extrabold sm:text-7xl">{movie.title}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-6 text-lg">
              <Rating value={movie.rating} />
              {movie.reviewCount > 0 && (
                <Link to="#reviews" className="inline-flex min-h-11 items-center underline underline-offset-4">
                  Viewers here: {movie.stars.toFixed(1)} out of 5 from {movie.reviewCount} {movie.reviewCount === 1 ? 'review' : 'reviews'}
                </Link>
              )}
            </p>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-haze">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {movie.overview && <p className="mt-6 max-w-prose">{movie.overview}</p>}
            {movie.nextShow && (
              <Link to={`/shows/${movie.nextShow.id}`} className="mt-4 inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                Next show {formatShowDay(movie.nextShow.startsAt)}, {formatShowTime(movie.nextShow.startsAt)}, at {movie.nextShow.cinema}, {movie.nextShow.city}
              </Link>
            )}
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button onClick={showShowtimes}>Book tickets</Button>
              <WatchlistButton key={movie.id} movieId={movie.id} />
              <ShareButton title={movie.title} />
              {!isOut && (
                <Button variant="secondary" onClick={() => saveFile('release-day.ics', 'text/calendar', releaseFile(movie))}>
                  Add release day to calendar
                </Button>
              )}
              {movie.trailerUrl && (
                <a href={movie.trailerUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                  Watch the trailer (opens in a new tab)
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
      {status === 'ready' && <TicketsForFilm movieId={movie.id} />}
      <Showtimes key={movie.id} movieId={movie.id} />
      {movie.cast.length > 0 && <Cast people={movie.cast} />}
      <Reviews key={`reviews ${movie.id}`} movieId={movie.id} />
      <RelatedMovies path={`/movies/${movie.id}/also-seen`} title="People who saw this also saw" />
      <RelatedMovies path={`/movies/${movie.id}/similar`} title="Similar movies" />
    </article>
  );
}
