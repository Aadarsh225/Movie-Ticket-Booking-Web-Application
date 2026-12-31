import { useNavigate, useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import MovieForm from '../../components/admin/MovieForm.jsx';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';

function useFinish() {
  const navigate = useNavigate();
  const notify = useToast();
  return (movie) => {
    notify(`“${movie.title}” was saved.`);
    navigate('/admin/movies');
  };
}

export function NewMovie() {
  const finish = useFinish();
  return (
    <AdminPage title="Add movie">
      <MovieForm save={(values) => api.post('/admin/movies', values)} onSaved={finish} />
    </AdminPage>
  );
}

export function EditMovie() {
  const { id } = useParams();
  const movie = useApi(`/admin/movies/${id}`);
  const finish = useFinish();
  return (
    <AdminPage
      title="Edit movie"
      actions={
        movie.data?.isActive && (
          <Button variant="secondary" to={`/movies/${id}`}>
            See its page
          </Button>
        )
      }
    >
      <Loaded request={movie}>{(data) => <MovieForm movie={data} save={(values) => api.patch(`/admin/movies/${id}`, values)} onSaved={finish} />}</Loaded>
    </AdminPage>
  );
}
