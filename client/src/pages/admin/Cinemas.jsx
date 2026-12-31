import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { facilities } from '../../lib/facilities.js';
import { formatLocalTime, formatShowDay, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

function CinemaForm({ cinema, onSaved }) {
  const { busy, error, submit } = useSubmit();
  const field = (name) => ({ name, defaultValue: cinema[name], error: fieldError(error, name), required: true });

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { name: data.get('name'), city: data.get('city'), address: data.get('address'), facilities: data.getAll('facilities'), phone: data.get('phone') || null, notice: data.get('notice') || null, isActive: data.has('isActive') };
    const saved = await submit(() => (cinema.id ? api.patch(`/admin/cinemas/${cinema.id}`, values) : api.post('/admin/cinemas', values)));
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label="Name" maxLength={100} {...field('name')} />
      <Input label="City" maxLength={100} {...field('city')} />
      <Input label="Address" maxLength={300} {...field('address')} />
      <fieldset>
        <legend className="font-medium">Facilities</legend>
        <div className="grid sm:grid-cols-2">
          {Object.entries(facilities).map(([value, label]) => (
            <Checkbox key={value} label={label} name="facilities" value={value} defaultChecked={cinema.facilities?.includes(value)} />
          ))}
        </div>
      </fieldset>
      <Input label="Phone number" type="tel" maxLength={20} {...field('phone')} required={false} hint="Optional. Visitors see it on the page of the cinema." />
      <Input label="Message for visitors" maxLength={200} {...field('notice')} required={false} hint="Such as The car park is closed this week. Leave it empty for none." />
      <Checkbox label="Open for booking" name="isActive" defaultChecked={cinema.isActive ?? true} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save cinema
      </Button>
    </form>
  );
}

const seatsIn = ({ screens }) => screens.reduce((sum, screen) => sum + screen.seatCount, 0);

function download(cinemas) {
  const header = ['Name', 'City', 'Address', 'Phone', 'Facilities', 'Screens', 'Seats', 'Showtimes until', 'State', 'Message for visitors'];
  const rows = cinemas.map((cinema) => [
    cinema.name,
    cinema.city,
    cinema.address,
    cinema.phone ?? '',
    cinema.facilities.map((name) => facilities[name]).join(', '),
    cinema.screens.length,
    seatsIn(cinema),
    cinema.lastShowAt ? formatLocalTime(cinema.lastShowAt) : '',
    cinema.isActive ? 'Open for booking' : 'Closed for booking',
    cinema.notice ?? '',
  ]);
  saveFile(`cinemas-${indianDate(new Date())}.csv`, 'text/csv', toCsv([header, ...rows]));
}

const countOf = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// A closed one needs no showtimes.
const isUnplanned = (cinema) => cinema.isActive && !cinema.lastShowAt;

function CinemaCard({ cinema, onEdit, onDelete }) {
  return (
    <li className="rounded-xl bg-midnight p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl">{cinema.name}</h2>
          <p className="mt-1 text-haze">
            {cinema.address}, {cinema.city}
          </p>
          {cinema.screens.length > 0 && (
            <p className="mt-1">
              {countOf(cinema.screens.length, 'screen')}, {countOf(seatsIn(cinema), 'seat')}
            </p>
          )}
          {cinema.lastShowAt ? <p className="mt-1">Showtimes planned until {formatShowDay(cinema.lastShowAt)}</p> : isUnplanned(cinema) && <p className="mt-1 text-marquee">No showtimes to come</p>}
          {cinema.facilities.length > 0 && <p className="mt-1 text-sm">{cinema.facilities.map((name) => facilities[name]).join(', ')}</p>}
          {cinema.phone && <p className="mt-1 text-sm">{cinema.phone}</p>}
          {cinema.notice && <p className="mt-1 max-w-prose break-words">Message: {cinema.notice}</p>}
          {!cinema.isActive && <p className="mt-1 text-marquee">Closed for booking</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {cinema.isActive && (
            <Button variant="quiet" to={`/cinemas/${cinema.id}`} aria-label={`See its page: ${cinema.name}`}>
              See its page
            </Button>
          )}
          <Button variant="secondary" aria-label={`Edit ${cinema.name}`} onClick={onEdit}>
            Edit
          </Button>
          <Button variant="secondary" aria-label={`Delete ${cinema.name}`} onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
      <ul aria-label={`Screens of ${cinema.name}`} className="mt-4 flex flex-wrap items-center gap-3">
        {cinema.screens.map((screen) => (
          <li key={screen.id}>
            <Link to={`/admin/screens/${screen.id}`} className="flex min-h-11 items-center rounded-md bg-velvet px-4 hover:bg-seam">
              {screen.name} <span className="ml-2 text-sm text-haze">{countOf(screen.seatCount, 'seat')}</span>{' '}
              {!screen.isActive && <span className="ml-2 text-marquee">closed</span>}
            </Link>
          </li>
        ))}
        <li>
          <Button variant="quiet" to={`/admin/cinemas/${cinema.id}/screens/new`} aria-label={`Add screen to ${cinema.name}`}>
            Add screen
          </Button>
        </li>
      </ul>
    </li>
  );
}

export default function Cinemas() {
  const cinemas = useApi('/admin/cinemas');
  const notify = useToast();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [text, setText] = useState('');
  const [onlyUnplanned, setOnlyUnplanned] = useState(false);
  const wanted = text.trim().toLowerCase();

  const found = (items) => items.filter((cinema) => `${cinema.name}, ${cinema.address}, ${cinema.city}`.toLowerCase().includes(wanted) && (!onlyUnplanned || isUnplanned(cinema)));

  const listed = found(cinemas.data?.items ?? []);

  function finish(message) {
    setEditing(null);
    notify(message);
    cinemas.reload();
  }

  return (
    <AdminPage
      title="Cinemas"
      actions={
        <div className="flex flex-wrap gap-3">
          {listed.length > 0 && (
            <Button variant="secondary" onClick={() => download(listed)}>
              Download as spreadsheet
            </Button>
          )}
          <Button onClick={() => setEditing({})}>Add cinema</Button>
        </div>
      }
    >
      <Loaded request={cinemas}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState title="No cinemas yet" message="Add a cinema, then give it a screen with seats." />
          ) : (
            <>
              {/* A choice that was made must stay visible when one cinema is left. */}
              {(items.length > 1 || text || onlyUnplanned) && (
                <div className="mb-6 flex flex-wrap items-end gap-x-8 gap-y-3">
                  <Input label="Name, city or address" type="search" maxLength={100} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="w-full max-w-lg" />
                  <Checkbox label="Only cinemas without showtimes to come" checked={onlyUnplanned} onChange={(event) => setOnlyUnplanned(event.target.checked)} />
                </div>
              )}
              <p role="status" className="text-haze">
                {listed.length === 0 && (onlyUnplanned && !wanted ? 'Every cinema that is open for booking has showtimes.' : 'No cinema matches.')}
              </p>
              <ul className="space-y-4">
                {listed.map((cinema) => (
                  <CinemaCard key={cinema.id} cinema={cinema} onEdit={() => setEditing(cinema)} onDelete={() => setDeleting(cinema)} />
                ))}
              </ul>
            </>
          )
        }
      </Loaded>
      <Modal open={Boolean(editing)} title={editing?.id ? 'Edit cinema' : 'Add cinema'} onClose={() => setEditing(null)}>
        <CinemaForm cinema={editing ?? {}} onSaved={(cinema) => finish(`${cinema.name} was saved.`)} />
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete cinema?"
        message={`${deleting?.name} will be deleted. If it has screens, it will be closed for booking instead.`}
        confirmLabel="Delete cinema"
        send={() => api.delete(`/admin/cinemas/${deleting.id}`)}
        onClose={() => setDeleting(null)}
        onDone={({ result }) => finish(result === 'deleted' ? 'The cinema was deleted.' : 'The cinema has screens, so it was closed for booking instead of deleted.')}
      />
    </AdminPage>
  );
}
