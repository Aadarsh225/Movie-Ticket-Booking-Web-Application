import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import SearchForm from '../../components/admin/SearchForm.jsx';
import Poster from '../../components/movies/Poster.jsx';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';
import { useSubmit } from '../../lib/useSubmit.js';

function Result({ movie, onImported }) {
  const { busy, error, submit } = useSubmit();

  async function add() {
    if (await submit(() => api.post('/admin/tmdb', { tmdbId: movie.tmdbId }))) onImported(movie);
  }

  return (
    <li className="flex gap-4 rounded-xl bg-midnight p-4">
      <Poster movie={movie} className="w-20 shrink-0 self-start" />
      <div className="min-w-0 flex-1">
        <h2 className="text-3xl">{movie.title}</h2>
        <p className="mt-1 mb-3 text-haze">{movie.releaseDate ? formatReleaseDate(movie.releaseDate) : 'No release date'}</p>
        {movie.movieId ? (
          <Link to={`/admin/movies/${movie.movieId}`} aria-label={`Already added: edit ${movie.title}`} className="inline-flex min-h-11 items-center underline decoration-seam underline-offset-4 hover:decoration-screen">
            Already added: edit
          </Link>
        ) : (
          <Button variant="secondary" loading={busy} aria-label={`Import ${movie.title}`} onClick={add}>
            Import
          </Button>
        )}
        {error && (
          <p role="alert" className="mt-2 text-blush">
            {error.message}
          </p>
        )}
      </div>
    </li>
  );
}

function Results({ title }) {
  const results = useApi(`/admin/tmdb?${new URLSearchParams({ q: title })}`);
  const notify = useToast();

  function finish(movie) {
    notify(`“${movie.title}” was imported.`);
    results.reload();
  }

  return (
    <Loaded request={results}>
      {({ items }) =>
        items.length === 0 ? (
          <p className="text-haze">TMDB has no movie with this title.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {items.map((movie) => (
              <Result key={movie.tmdbId} movie={movie} onImported={finish} />
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

export default function ImportMovie() {
  const { values, change } = useListParams(['q']);

  return (
    <AdminPage title="Import from TMDB">
      <SearchForm label="Movie title" value={values.q} onSearch={(q) => change({ q })} />
      {values.q ? <Results title={values.q} /> : <p className="text-haze">Search for a movie to copy its details, poster and cast. You can change them afterwards.</p>}
    </AdminPage>
  );
}
