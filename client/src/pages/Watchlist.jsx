import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import MovieCard, { movieGrid, MovieCardsLoading } from '../components/movies/MovieCard.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import Button from '../components/ui/Button.jsx';
import Checkbox from '../components/ui/Checkbox.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import SearchForm from '../components/ui/SearchForm.jsx';
import Select from '../components/ui/Select.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { api, describeError } from '../lib/api.js';
import { formatShowDay, formatShowTime } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useListParams } from '../lib/useListParams.js';
import { useSubmit } from '../lib/useSubmit.js';

// One line for each film, with a link to it.
const describeFilms = (movies) => ['Films I want to see:', ...movies.map(({ id, title }) => `${title}: ${window.location.origin}/movies/${id}`), 'All films:'].join('\n');

const sorts = [
  ['', 'Saved last first'],
  ['rating', 'Best rated first'],
  ['title', 'Title A to Z'],
  ['next', 'Next show first'],
  ['shortest', 'Shortest first'],
];

function SavedMovie({ movie, onRemoved }) {
  const { busy, submit } = useSubmit();
  const notify = useToast();

  async function remove() {
    const done = await submit(async () => {
      try {
        return await api.delete(`/watchlist/${movie.id}`);
      } catch (failure) {
        notify(describeError(failure).message, 'error');
        throw failure;
      }
    });
    if (done) onRemoved();
  }

  return (
    <div>
      <MovieCard movie={movie} />
      {movie.nextShowAt ? (
        <Link to={`/shows/${movie.nextShowId}`} className="mt-1 flex min-h-11 items-center text-sm font-semibold text-marquee underline underline-offset-4">
          Next show {formatShowDay(movie.nextShowAt)}, {formatShowTime(movie.nextShowAt)} <span className="sr-only">of {movie.title}, choose seats</span>
        </Link>
      ) : (
        <p className="mt-1 text-sm">No showtimes now</p>
      )}
      {movie.seen && <p className="text-sm font-semibold text-marquee">You have seen it</p>}
      <Button variant="quiet" loading={busy} onClick={remove}>
        Remove <span className="sr-only">{movie.title}</span>
      </Button>
    </div>
  );
}

function PutBack({ movie, onDone }) {
  const { busy, error, submit } = useSubmit();

  async function save() {
    if (await submit(() => api.put(`/watchlist/${movie.id}`))) onDone();
  }

  return (
    <div className="mt-5">
      <Button variant="secondary" loading={busy} onClick={save}>
        Put {movie.title} back
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-blush">
          {error.message}
        </p>
      )}
    </div>
  );
}

// Any film that fits the choices, also from another page of the list.
function ChooseFilm({ data: { items, page, pages, total }, query }) {
  const navigate = useNavigate();
  const { busy, error, submit } = useSubmit();

  async function choose() {
    // Every page but the last is full.
    const perPage = page < pages ? items.length : (total - items.length) / (pages - 1) || total;
    const place = Math.floor(Math.random() * total);
    const params = new URLSearchParams(query);
    params.set('page', Math.floor(place / perPage) + 1);
    const found = await submit(() => api.get(`/watchlist?${params}`));
    // A film may have left the list in another tab.
    const film = found?.items[place % perPage] ?? found?.items[0];
    if (film) navigate(`/movies/${film.id}`);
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

export default function Watchlist() {
  const { values, page, query, change, goTo } = useListParams(['bookable', 'unseen', 'genre', 'sort', 'q']);
  const { data, error, loading, reload } = useApi(`/watchlist?${query}`);
  // An extra: without it the other choices still work. A genre from the address stays visible, also when no saved film has it any more.
  const saved = useApi('/watchlist/genres').data?.items ?? [];
  const genres = values.genre && !saved.includes(values.genre) ? [...saved, values.genre] : saved;
  const isNarrowed = Boolean(values.q || values.genre || values.bookable || values.unseen);
  const heading = useRef(null);
  const notify = useToast();
  const [asking, setAsking] = useState(false);
  // The film that was removed last.
  const [removed, setRemoved] = useState(null);
  const [timesCleared, setTimesCleared] = useState(0);

  // The button may be gone, so the focus needs another place, once the dialog is closed.
  useEffect(() => {
    if (timesCleared) heading.current.focus();
  }, [timesCleared]);

  function clearChoices() {
    change({ q: '', genre: '', bookable: '', unseen: '' });
    // The button goes, so the focus needs another place.
    heading.current.focus();
  }

  function finishClearing({ removed: count }) {
    notify(count === 1 ? '1 film was removed from your watchlist.' : `${count} films were removed from your watchlist.`);
    setRemoved(null);
    setTimesCleared(timesCleared + 1);
    if (page > 1) goTo(1);
    else reload();
  }

  function finishPuttingBack() {
    notify(`${removed.title} is back on your watchlist.`);
    setRemoved(null);
    heading.current.focus();
    reload();
  }

  function finish(movie) {
    notify(`${movie.title} was removed from your watchlist.`);
    setRemoved(movie);
    // The button is gone, so the focus needs another place.
    heading.current.focus();
    // The last one on a page leaves that page empty.
    if (data.items.length === 1 && page > 1) goTo(page - 1);
    else reload();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Watchlist | Movie Ticket Booking</title>
      <h1 ref={heading} tabIndex={-1} className="text-5xl font-extrabold outline-none sm:text-6xl">
        Watchlist
      </h1>
      <p className="mt-3 max-w-prose text-haze">Save a film before its showtimes are out, and you get an email when booking opens, unless you turned that off in your profile.</p>
      {removed && <PutBack key={removed.id} movie={removed} onDone={finishPuttingBack} />}
      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
        <SearchForm className="" label="Title" value={values.q} onSearch={(q) => change({ q })} />
        {(genres.length > 1 || values.genre) && <Select label="Genre" value={values.genre} onChange={(event) => change({ genre: event.target.value })} options={[['', 'Any genre'], ...genres.map((genre) => [genre, genre])]} />}
        <Select label="Sort by" value={values.sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} />
        <Checkbox label="Only films I can book now" checked={values.bookable === 'true'} onChange={(event) => change({ bookable: event.target.checked ? 'true' : '' })} />
        <Checkbox label="Only films I have not seen" checked={values.unseen === 'true'} onChange={(event) => change({ unseen: event.target.checked ? 'true' : '' })} />
        {isNarrowed && (
          <Button variant="quiet" onClick={clearChoices}>
            Clear these choices
          </Button>
        )}
      </div>
      <div className="mt-6">
        {loading && <MovieCardsLoading count={5} />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.items.length === 0 && values.q && <p className="text-haze">None of these films has this in its title.</p>}
        {data?.items.length === 0 && !values.q && values.genre && <p className="text-haze">None of your saved films fits these choices.</p>}
        {data?.items.length === 0 && !values.q && !values.genre && values.bookable && <p className="text-haze">None of your saved films {values.unseen ? 'that you have not seen ' : ''}can be booked right now.</p>}
        {data?.items.length === 0 && !values.q && !values.genre && !values.bookable && values.unseen && <p className="text-haze">There is no saved film left that you have not seen.</p>}
        {data?.items.length === 0 && !values.q && !values.genre && !values.bookable && !values.unseen && (
          <EmptyState title="Nothing saved yet" message="Open a movie and choose “Add to watchlist” to find it here later.">
            <Button to="/movies">Browse movies</Button>
          </EmptyState>
        )}
        {data?.items.length > 0 && (
          <>
            <p className="mb-4 text-haze">
              {data.total} {data.total === 1 ? 'film' : 'films'} {isNarrowed ? 'with these choices' : 'saved'}
            </p>
            {data.total > 1 && (
              <div className="mb-6">
                <ChooseFilm data={data} query={query} />
              </div>
            )}
            <h2 className="sr-only">Saved movies</h2>
            <div className={movieGrid}>
              {data.items.map((movie) => (
                <SavedMovie key={movie.id} movie={movie} onRemoved={() => finish(movie)} />
              ))}
            </div>
            <Pagination page={page} pages={data.pages} onChange={goTo} />
            <div className="mt-8 flex flex-wrap gap-3">
              <ShareButton label="Share these films" title="Films I want to see" text={describeFilms(data.items)} url={`${window.location.origin}/movies`} />
              {data.items.some((movie) => movie.seen) && (
                <Button variant="secondary" onClick={() => setAsking(true)}>
                  Remove all films I have seen
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title="Remove all films you have seen?"
        message="They leave your watchlist, also those on other pages of it. Your ratings and reviews stay."
        confirmLabel="Remove films"
        send={() => api.delete('/watchlist/seen')}
        onClose={() => setAsking(false)}
        onDone={finishClearing}
      />
    </div>
  );
}
