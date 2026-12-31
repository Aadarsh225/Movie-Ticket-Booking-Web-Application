import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const stateOf = (movie) => (!movie.isActive ? 'Hidden' : movie.isFeatured ? 'Featured' : 'Visible');

const states = [
  ['', 'All movies'],
  ['unplanned', 'Without showtimes'],
  ['featured', 'Featured'],
  ['hidden', 'Hidden'],
  ['incomplete', 'Missing details'],
];

const missingFrom = (movie) =>
  [
    ['poster', movie.posterUrl],
    ['age rating', movie.certificate],
    ['description', movie.overview],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name)
    .join(', ');

const sorts = [
  ['', 'Added last first'],
  ['title', 'Title A to Z'],
  ['wanted', 'Most wanted first'],
  ['fewest', 'Fewest showtimes first'],
  ['best', 'Best reviewed first'],
  ['worst', 'Worst reviewed first'],
];

export default function Movies() {
  const { values, page, query, change, goTo } = useListParams(['q', 'state', 'sort']);
  const movies = useApi(`/admin/movies?${query}`);
  const notify = useToast();
  const [chosen, setChosen] = useState(null);

  function finish({ result }) {
    notify(result === 'deleted' ? 'The movie was deleted.' : 'The movie has showtimes, so it was hidden instead of deleted.');
    movies.reload();
  }

  return (
    <AdminPage
      title="Movies"
      actions={
        <div className="flex flex-wrap gap-3">
          <DownloadButton path="/admin/movies/export" name="films" filters={values} />
          <Button variant="secondary" to="/admin/movies/import">
            Import from TMDB
          </Button>
          <Button to="/admin/movies/new">Add movie</Button>
        </div>
      }
    >
      <div className="flex flex-wrap items-start gap-x-4">
        <SearchForm label="Title" value={values.q} onSearch={(q) => change({ q })} />
        <Select label="Show" value={values.state} onChange={(event) => change({ state: event.target.value })} options={states} className="mb-6" />
        <Select label="Sort by" value={values.sort} onChange={(event) => change({ sort: event.target.value })} options={sorts} className="mb-6" />
      </div>
      <Loaded request={movies}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q || values.state ? 'No movie matches this search.' : 'There are no movies yet. Add the first one.'}</p>
          ) : (
            <>
              <Table label="Movies" columns={['Title', 'Release date', 'State', 'On watchlists', 'Customer reviews', 'Change']}>
                {items.map((movie) => (
                  <tr key={movie.id}>
                    <td>
                      <Link to={`/admin/movies/${movie.id}`} className="font-semibold underline decoration-seam underline-offset-4 hover:decoration-screen">
                        {movie.title}
                      </Link>
                      {values.state === 'incomplete' && <span className="block text-sm text-haze">Missing: {missingFrom(movie)}</span>}
                    </td>
                    <td className="whitespace-nowrap">{formatReleaseDate(movie.releaseDate)}</td>
                    <td className={movie.isActive ? '' : 'text-haze'}>{stateOf(movie)}</td>
                    <td>{movie.savedBy}</td>
                    <td className="whitespace-nowrap">
                      {movie.reviewCount > 0 ? (
                        <Link to={`/admin/reviews?${new URLSearchParams({ show: 'all', q: movie.title })}`} aria-label={`${movie.stars.toFixed(1)} of 5, reviews of ${movie.title}`} className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                          {movie.stars.toFixed(1)} of 5
                        </Link>
                      ) : (
                        <span className="text-haze">None yet</span>
                      )}
                      {movie.reviewCount > 0 && <span className="block text-sm text-haze">{movie.reviewCount === 1 ? '1 review' : `${movie.reviewCount} reviews`}</span>}
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <Button variant="secondary" to={`/admin/shows?movieId=${movie.id}`} aria-label={`Showtimes (${movie.upcomingShows}) of ${movie.title}`}>
                          Showtimes ({movie.upcomingShows})
                        </Button>
                        <Button variant="secondary" aria-label={`Delete ${movie.title}`} onClick={() => setChosen(movie)}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <ConfirmDialog
        open={Boolean(chosen)}
        title="Delete movie?"
        message={`“${chosen?.title}” will be deleted. If it has showtimes, it will be hidden from customers instead.`}
        confirmLabel="Delete movie"
        send={() => api.delete(`/admin/movies/${chosen.id}`)}
        onClose={() => setChosen(null)}
        onDone={finish}
      />
    </AdminPage>
  );
}
