import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import SearchForm from '../../components/admin/SearchForm.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const stateOf = (movie) => (!movie.isActive ? 'Hidden' : movie.isFeatured ? 'Featured' : 'Visible');

export default function Movies() {
  const { values, page, query, change, goTo } = useListParams(['q']);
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
          <Button variant="secondary" to="/admin/movies/import">
            Import from TMDB
          </Button>
          <Button to="/admin/movies/new">Add movie</Button>
        </div>
      }
    >
      <SearchForm label="Title" value={values.q} onSearch={(q) => change({ q })} />
      <Loaded request={movies}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q ? 'No movie matches this search.' : 'There are no movies yet. Add the first one.'}</p>
          ) : (
            <>
              <Table label="Movies" columns={['Title', 'Release date', 'State', 'Change']}>
                {items.map((movie) => (
                  <tr key={movie.id}>
                    <td>
                      <Link to={`/admin/movies/${movie.id}`} className="font-semibold underline decoration-seam underline-offset-4 hover:decoration-screen">
                        {movie.title}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">{formatReleaseDate(movie.releaseDate)}</td>
                    <td className={movie.isActive ? '' : 'text-haze'}>{stateOf(movie)}</td>
                    <td>
                      <Button variant="secondary" aria-label={`Delete ${movie.title}`} onClick={() => setChosen(movie)}>
                        Delete
                      </Button>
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
