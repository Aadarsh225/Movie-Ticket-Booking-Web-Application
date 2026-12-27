import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import { layoutOf, layoutProblem, newLayout } from '../../components/admin/layout.js';
import LayoutEditor from '../../components/admin/LayoutEditor.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import SeatPlan from '../../components/admin/SeatPlan.jsx';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

function Problem({ children }) {
  return (
    <p role="alert" className="mt-4 text-blush">
      {children}
    </p>
  );
}

function CinemaName({ cinema }) {
  return (
    <p className="mb-6 text-haze">
      <Link to="/admin/cinemas" className="underline underline-offset-4 hover:text-screen">
        Cinemas
      </Link>{' '}
      / {cinema.name}, {cinema.city}
    </p>
  );
}

function NewScreenForm({ cinema }) {
  const [layout, setLayout] = useState(() => newLayout(8, 12));
  const { busy, error, submit } = useSubmit();
  const navigate = useNavigate();
  const notify = useToast();
  const problem = layoutProblem(layout);

  async function save(event) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get('name');
    const screen = await submit(() => api.post('/admin/screens', { cinemaId: cinema.id, name, rows: layout.rows }));
    if (!screen) return;
    notify(`${screen.name} was added.`);
    navigate('/admin/cinemas');
  }

  return (
    <form onSubmit={save}>
      <Input label="Screen name" name="name" required maxLength={50} error={fieldError(error, 'name')} className="mb-8 max-w-sm" />
      <LayoutEditor layout={layout} onChange={setLayout} />
      {(problem || error) && <Problem>{problem ?? error.message}</Problem>}
      <Button type="submit" loading={busy} disabled={Boolean(problem)} className="mt-6">
        Save screen
      </Button>
    </form>
  );
}

export function NewScreen() {
  const { cinemaId } = useParams();
  const cinema = useApi(`/admin/cinemas/${cinemaId}`);
  return (
    <AdminPage title="Add screen">
      <Loaded request={cinema}>
        {(data) => (
          <>
            <CinemaName cinema={data} />
            <NewScreenForm cinema={data} />
          </>
        )}
      </Loaded>
    </AdminPage>
  );
}

function ScreenDetails({ screen }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const saved = await submit(() => api.patch(`/admin/screens/${screen.id}`, { name: data.get('name'), isActive: data.has('isActive') }));
    if (saved) notify(`${saved.name} was saved.`);
  }

  return (
    <form onSubmit={save} className="max-w-sm">
      <Input label="Screen name" name="name" required maxLength={50} defaultValue={screen.name} error={fieldError(error, 'name')} />
      <Checkbox label="Open for booking" name="isActive" defaultChecked={screen.isActive} />
      {error && <Problem>{error.message}</Problem>}
      <Button type="submit" loading={busy} className="mt-3">
        Save details
      </Button>
    </form>
  );
}

function ScreenLayout({ screen, onLocked }) {
  const [layout, setLayout] = useState(() => layoutOf(screen.seats));
  const { busy, error, submit } = useSubmit();
  const notify = useToast();
  const problem = layoutProblem(layout);

  async function save() {
    const saved = await submit(() => api.put(`/admin/screens/${screen.id}/layout`, { rows: layout.rows }));
    if (saved) notify('The seat layout was saved.');
  }

  return (
    <>
      <LayoutEditor layout={layout} onChange={setLayout} />
      {(problem || error) && <Problem>{problem ?? error.message}</Problem>}
      <div className="mt-6 flex gap-3">
        <Button loading={busy} disabled={Boolean(problem)} onClick={save}>
          Save layout
        </Button>
        {error?.code === 'LAYOUT_LOCKED' && (
          <Button variant="secondary" onClick={onLocked}>
            Show the saved layout
          </Button>
        )}
      </div>
    </>
  );
}

export function EditScreen() {
  const { id } = useParams();
  const request = useApi(`/admin/screens/${id}`);
  const navigate = useNavigate();
  const notify = useToast();
  const [deleting, setDeleting] = useState(false);

  function finish({ result }) {
    notify(result === 'deleted' ? 'The screen was deleted.' : 'The screen has showtimes, so it was closed for booking instead of deleted.');
    navigate('/admin/cinemas');
  }

  return (
    <AdminPage
      title="Edit screen"
      actions={
        request.data && (
          <Button variant="secondary" onClick={() => setDeleting(true)}>
            Delete screen
          </Button>
        )
      }
    >
      <Loaded request={request}>
        {(screen) => (
          <>
            <CinemaName cinema={screen.cinema} />
            <ScreenDetails screen={screen} />
            <h2 className="mt-12 mb-4 text-3xl">Seat layout</h2>
            {screen.layoutLocked ? (
              <>
                <p className="mb-4 text-haze">This screen already has showtimes, so its seats cannot change. For a different layout, add a new screen.</p>
                <SeatPlan layout={layoutOf(screen.seats)} />
              </>
            ) : (
              <ScreenLayout screen={screen} onLocked={request.reload} />
            )}
          </>
        )}
      </Loaded>
      <ConfirmDialog
        open={deleting}
        title="Delete screen?"
        message="The screen and its seats will be deleted. If it has showtimes, it will be closed for booking instead."
        confirmLabel="Delete screen"
        send={() => api.delete(`/admin/screens/${id}`)}
        onClose={() => setDeleting(false)}
        onDone={finish}
      />
    </AdminPage>
  );
}
