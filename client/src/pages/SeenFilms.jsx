import { useRef, useState } from 'react';
import { Link } from 'react-router';
import CinemaReply from '../components/movies/CinemaReply.jsx';
import Poster from '../components/movies/Poster.jsx';
import SeenFilmsFile from '../components/movies/SeenFilmsFile.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import StarPicker from '../components/movies/StarPicker.jsx';
import Stars from '../components/movies/Stars.jsx';
import Button from '../components/ui/Button.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import SearchForm from '../components/ui/SearchForm.jsx';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { api } from '../lib/api.js';
import { formatPrice, formatReleaseDate, formatRuntime, indianDate } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useListParams } from '../lib/useListParams.js';
import { useSubmit } from '../lib/useSubmit.js';

const sorts = [
  ['', 'Seen last first'],
  ['rating', 'My best rated first'],
  ['visits', 'Seen most often first'],
];

const linkClass = 'inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4';

function RateFilm({ film, onRated }) {
  const [rating, setRating] = useState(0);
  const { busy, error, submit } = useSubmit();

  async function save(event) {
    event.preventDefault();
    const path = `/movies/${film.id}/review`;
    const saved = await submit(async () => {
      // A review written in another tab since this list was loaded keeps its text.
      const { review } = (await api.get(path)).data;
      return api.put(path, { rating, text: review?.text ?? '', spoiler: review?.spoiler ?? false });
    });
    if (saved) onRated(saved.review);
  }

  return (
    <form onSubmit={save} className="mt-2 space-y-2">
      <StarPicker
        legend={
          <>
            Your rating <span className="sr-only">of {film.title}</span>
          </>
        }
        value={rating}
        onChange={setRating}
      />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      {rating > 0 && (
        <Button type="submit" variant="secondary" loading={busy}>
          Save rating <span className="sr-only">of {film.title}</span>
        </Button>
      )}
    </form>
  );
}

// A film that is no longer on the site has no page to link to.
function SeenFilm({ film }) {
  const path = `/movies/${film.id}`;
  const item = useRef(null);
  const notify = useToast();
  // What was saved here, until the list is loaded again.
  const [review, setReview] = useState({ rating: film.myRating, text: film.myReview });

  function finish(saved) {
    setReview(saved);
    notify('Your rating was saved.');
    // The button goes, so the focus needs another place.
    item.current.querySelector('a').focus();
  }

  return (
    <li ref={item} className="flex gap-4 rounded-xl bg-midnight p-4 sm:gap-6">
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
          {film.lastCinema && ` at ${film.lastCinema}`}
        </p>
        {review.rating && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2">
            Your rating <Stars rating={review.rating} />
          </p>
        )}
        {review.text && <p className="mt-2 max-w-prose break-words whitespace-pre-line">{review.text}</p>}
        {film.reply && <CinemaReply text={film.reply} />}
        {film.helpful > 0 && (
          <p className="mt-2 text-sm text-haze">
            {film.helpful} {film.helpful === 1 ? 'person' : 'people'} found your review helpful
          </p>
        )}
        {film.isActive && !review.rating && <RateFilm film={film} onRated={finish} />}
        {film.isActive && (
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to={`${path}#reviews`} className={linkClass}>
              {review.rating ? 'Change your review' : 'Write a review'} <span className="sr-only">of {film.title}</span>
            </Link>
            {film.canBook && (
              <Link to={path} className={linkClass}>
                See it again <span className="sr-only">: {film.title}</span>
              </Link>
            )}
            {/* Only the stars: a text may give away the story. */}
            {review.rating && (
              <ShareButton
                label={
                  <span>
                    Share your rating <span className="sr-only">of {film.title}</span>
                  </span>
                }
                title={film.title}
                text={`I gave ${film.title} ${review.rating} out of 5 stars.`}
                url={`${window.location.origin}${path}`}
              />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

// An extra: nothing appears without habits, or when they cannot be loaded.
function Habits({ data }) {
  if (!data) return null;
  const genres = data.genres ?? [];
  const lines = [
    ['Genre you see most', data.genre],
    ['Cinema you go to most', data.cinema],
    ['Stars you give on average', data.averageRating && `${data.averageRating.toFixed(1)} out of 5`],
    // The parts of the total, so one alone says nothing new.
    ['Films by genre', genres.length > 1 && genres.map(({ name, films }) => `${name} ${films}`).join(', ')],
  ].filter(([, value]) => value);
  if (lines.length === 0) return null;
  return (
    <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
      {lines.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-haze">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function SeenFilms() {
  const { values, page, query, change, goTo } = useListParams(['show', 'sort', 'year', 'q']);
  const { data: habits } = useApi('/me/habits');
  const { data, error, loading, reload } = useApi(`/me/films?${query}`);
  const unrated = values.show === 'unrated';
  const { q, year } = values;
  // A year from the address stays visible, also when nothing was seen in it.
  const years = [...new Set([...(habits?.years ?? []), ...(year ? [year] : [])])].sort().reverse();

  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <title>Films you have seen | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Films you have seen</h1>
      {data?.total > 0 && !unrated && !q && (
        <p className="mt-3 text-haze">
          {data.total} {data.total === 1 ? 'film' : 'films'}, {formatRuntime(data.minutes)} in the cinema{year && ` in ${year}`}
        </p>
      )}
      {data?.spent > 0 && !unrated && !q && (
        <p className="text-haze">
          You paid {formatPrice(data.spent)} for tickets and snacks{data.saved > 0 && `, and promo codes saved you ${formatPrice(data.saved)}`}
        </p>
      )}
      <Habits data={habits} />
      {/* Stays while loading, so that the field keeps the focus. */}
      {(unrated || q || year || data?.total !== 0) && (
        <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
          <SearchForm className="" label="Title" value={q} onSearch={(text) => change({ q: text })} />
          {!unrated && <Select label="Sort by" value={values.sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} />}
          {(years.length > 1 || year) && <Select label="Seen in" value={year} onChange={(event) => change({ year: event.target.value })} options={[['', 'Any year'], ...years.map((option) => [option, option])]} />}
          <Checkbox label="Only films I have not rated" checked={unrated} onChange={(event) => change({ show: event.target.checked ? 'unrated' : '', sort: '' })} />
        </div>
      )}
      <div className="mt-6">
        {loading && (
          <div role="status" className="space-y-4">
            <span className="sr-only">Loading films</span>
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        )}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.total === 0 && q && <p className="text-haze">None of these films has this in its title.</p>}
        {data?.total === 0 && !q && year && <p className="text-haze">{unrated ? `You have no film left to rate from ${year}.` : `You saw no films in ${year}.`}</p>}
        {data?.total === 0 && !q && !year && unrated && <EmptyState title="Nothing left to rate" message="You have rated every film you have seen that is still on the site." />}
        {data?.total === 0 && !q && !year && !unrated && (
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
        {data && <Pagination page={page} pages={data.pages} onChange={goTo} />}
        {data?.items.length > 0 && <SeenFilmsFile query={query} />}
      </div>
    </div>
  );
}
