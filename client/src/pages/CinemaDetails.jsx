import { useState } from 'react';
import { Link, useParams } from 'react-router';
import Poster from '../components/movies/Poster.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import ShowsByDay from '../components/movies/ShowsByDay.jsx';
import ShowtimeFilters from '../components/movies/ShowtimeFilters.jsx';
import ShowtimeLinks from '../components/movies/ShowtimeLinks.jsx';
import ShowtimeSummary from '../components/movies/ShowtimeSummary.jsx';
import Button from '../components/ui/Button.jsx';
import CallLink from '../components/ui/CallLink.jsx';
import Input from '../components/ui/Input.jsx';
import CopyButton from '../components/ui/CopyButton.jsx';
import MapLink from '../components/ui/MapLink.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { facilities } from '../lib/facilities.js';
import { formatLanguage, formatRuntime } from '../lib/format.js';
import { groupBy } from '../lib/groupBy.js';
import { useApi } from '../lib/useApi.js';
import { useFavourites } from '../lib/useFavourites.js';

function Films({ shows }) {
  return (
    <ul className="mt-6 space-y-4">
      {[...groupBy(shows, (show) => show.movie.id).values()].map((movieShows) => {
        const { movie } = movieShows[0];
        return (
          <li key={movie.id} className="flex gap-5 rounded-lg bg-midnight p-5">
            <Poster movie={movie} className="hidden w-28 shrink-0 self-start sm:flex" />
            <div className="min-w-0">
              <h2 className="text-3xl">
                <Link to={`/movies/${movie.id}`} className="hover:underline">
                  {movie.title}
                </Link>
              </h2>
              <p className="mt-1 text-haze">
                {formatRuntime(movie.runtime)}, {formatLanguage(movie.language)}
              </p>
              <ShowtimeLinks shows={movieShows} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CinemaShowtimes({ shows }) {
  const [text, setText] = useState('');
  const hasSeveral = new Set(shows.map((show) => show.movie.id)).size > 1;
  const wanted = shows.filter((show) => show.movie.title.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <>
      <ShowtimeSummary shows={shows} atCinema />
      {hasSeveral && <Input label="Film" type="search" maxLength={100} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="mb-6 max-w-lg" />}
      <div aria-live="polite">{wanted.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No film showing here has this in its title.</p>}</div>
      {wanted.length > 0 && <ShowtimeFilters shows={wanted}>{(matching) => <ShowsByDay shows={matching}>{(dayShows) => <Films shows={dayShows} />}</ShowsByDay>}</ShowtimeFilters>}
    </>
  );
}

function FavouriteButton({ id }) {
  const [favourites, toggle] = useFavourites();
  return (
    <Button variant="secondary" onClick={() => toggle(id)}>
      {favourites.includes(id) ? 'Remove from favourites' : 'Add to favourites'}
    </Button>
  );
}

function Screens({ screens }) {
  return (
    <section aria-label="Screens" className="mt-14">
      <h2 className="mb-5 text-4xl">Screens</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {screens.map(({ id, name, seats, wheelchairSpaces }) => (
          <li key={id} className="rounded-xl bg-midnight p-5">
            <h3 className="text-2xl break-words">{name}</h3>
            <p className="mt-1">
              {seats} {seats === 1 ? 'seat' : 'seats'}
            </p>
            {wheelchairSpaces > 0 && (
              <p className="text-haze">
                {wheelchairSpaces} of them {wheelchairSpaces === 1 ? 'is a wheelchair space' : 'are wheelchair spaces'}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CinemaDetails() {
  const { id } = useParams();
  const { data: cinema, error, loading, reload } = useApi(`/cinemas/${encodeURIComponent(id)}`);

  if (loading) {
    return (
      <div role="status" className="mx-auto max-w-7xl space-y-6 px-4 pt-10 sm:px-6">
        <span className="sr-only">Loading the cinema</span>
        <Skeleton className="h-16 w-1/2" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (error?.status === 404 || error?.status === 400) {
    return (
      <EmptyState page title="Cinema not found" message="It may have closed.">
        <Button to="/cinemas">See all cinemas</Button>
      </EmptyState>
    );
  }
  if (error) return <ErrorState page message={error.message} onRetry={reload} />;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>{`${cinema.name}, ${cinema.city} | Movie Ticket Booking`}</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">{cinema.name}</h1>
      <p className="mt-3 text-lg text-haze">
        {cinema.address}, {cinema.city}
      </p>
      {cinema.notice && <p className="mt-3 max-w-prose text-lg font-semibold break-words text-marquee">{cinema.notice}</p>}
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        <CopyButton text={`${cinema.name}, ${cinema.address}, ${cinema.city}`} label="Copy address" />
        <MapLink place={`${cinema.name}, ${cinema.address}, ${cinema.city}`} />
        <CallLink phone={cinema.phone} />
      </div>
      {cinema.facilities.length > 0 && (
        <ul aria-label="Facilities" className="mt-3 flex flex-wrap gap-2">
          {cinema.facilities.map((name) => (
            <li key={name} className="rounded-md bg-velvet px-3 py-1.5">
              {facilities[name]}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <FavouriteButton id={cinema.id} />
        <ShareButton title={`${cinema.name}, ${cinema.city}`} />
      </div>
      <div className="mt-8">
        {cinema.shows.length === 0 ? (
          <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No showtimes are open for booking here yet. Check back soon.</p>
        ) : (
          <CinemaShowtimes key={cinema.id} shows={cinema.shows} />
        )}
      </div>
      {cinema.screens?.length > 0 && <Screens screens={cinema.screens} />}
    </div>
  );
}
