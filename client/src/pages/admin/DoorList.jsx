import { useState } from 'react';
import { useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import StaffButton from '../../components/admin/StaffButton.jsx';
import Table from '../../components/admin/Table.jsx';
import { seatName } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import Input from '../../components/ui/Input.jsx';
import { useToast } from '../../context/toast-context.js';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatLocalTime, formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

// Several people check tickets in at the same time.
const REFRESH_MS = 10_000;

function Seats({ items: loaded, show }) {
  const notify = useToast();
  // Tickets checked in here, until the next answer includes them. Loading again would lose the search.
  const [here, setHere] = useState({});
  const times = here.loaded === loaded ? here.times : {};
  const items = loaded.map((seat) => ({ ...seat, checkedInAt: seat.checkedInAt ?? times[seat.bookingId] }));
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [byName, setByName] = useState(false);
  const [text, setText] = useState('');
  const missing = items.filter((seat) => !seat.checkedInAt);
  const spaces = items.filter((seat) => seat.wheelchair);
  const wanted = text.trim().toLowerCase();
  const matching = (onlyMissing ? missing : items).filter((seat) => [seat.label, seat.customer, seat.reference].some((value) => value.toLowerCase().includes(wanted)));
  // Several seats of one person stay in the order of the hall.
  const found = byName ? matching.toSorted((a, b) => a.customer.localeCompare(b.customer)) : matching;

  function finishCheckIn({ id, reference, seats, checkedInAt }) {
    notify(`${reference} is checked in: ${seats.length} ${seats.length === 1 ? 'seat' : 'seats'}.`);
    setHere((latest) => ({ loaded, times: { ...(latest.loaded === loaded && latest.times), [id]: checkedInAt } }));
  }

  function download() {
    const rows = found.map((seat) => [seatName(seat), seat.customer, seat.reference, seat.checkedInAt ? formatLocalTime(seat.checkedInAt) : '']);
    saveFile(`door-list-${formatLocalTime(show.startsAt).replace(' ', '-').replace(':', '')}.csv`, 'text/csv', toCsv([['Seat', 'Customer', 'Reference', 'Checked in at'], ...rows]));
  }

  return (
    <>
      <p className="mb-2">
        {items.length - missing.length} of {items.length} sold seats checked in
      </p>
      {spaces.length > 0 && (
        <p className="mb-2">
          {spaces.length} {spaces.length === 1 ? 'wheelchair space is' : 'wheelchair spaces are'} booked: {spaces.map((seat) => seat.label).join(', ')}
        </p>
      )}
      <div className="mb-4 space-y-3 print:hidden">
        <Input label="Seat, name or reference" type="search" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" className="max-w-sm" />
        <Checkbox label="Only seats not checked in yet" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} />
        <Checkbox label="In order of the names" checked={byName} onChange={(event) => setByName(event.target.checked)} />
        {found.length > 0 && (
          <Button variant="secondary" onClick={download}>
            Download as spreadsheet
          </Button>
        )}
      </div>
      <p aria-live="polite" className="text-haze">
        {found.length === 0 && (onlyMissing && missing.length === 0 ? 'Everyone has arrived.' : 'No seat matches.')}
      </p>
      {found.length > 0 && (
        <Table label="Door list" columns={['Seat', 'Customer', 'Reference', 'Checked in']}>
          {found.map((seat) => (
            <tr key={seat.id}>
              <td className="font-semibold">{seatName(seat)}</td>
              <td className="break-words">{seat.customer}</td>
              <td className="tracking-wider">{seat.reference}</td>
              <td>
                {seat.checkedInAt ? (
                  formatShowTime(seat.checkedInAt)
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>Not yet</span>
                    <div className="print:hidden">
                      <StaffButton booking={{ id: seat.bookingId, reference: seat.reference }} path="check-in" label="Check in" variant="secondary" onDone={finishCheckIn} />
                    </div>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

export default function DoorList() {
  const { id } = useParams();
  const list = useApi(`/admin/shows/${encodeURIComponent(id)}/door`, { refreshMs: REFRESH_MS });
  return (
    <AdminPage
      title="Door list"
      actions={
        <Button className="print:hidden" onClick={() => window.print()}>
          Print list
        </Button>
      }
    >
      <Loaded request={list}>
        {({ show, items, snacks }) => (
          <>
            <p className="mb-6">
              <strong>{show.movie.title}</strong>, {formatShowDay(show.startsAt)}, {formatShowTime(show.startsAt)}, {show.cinema.name}, {show.screen.name}
            </p>
            {snacks.length > 0 && (
              <section aria-labelledby="snacks" className="mb-6 rounded-xl bg-midnight p-5">
                <h2 id="snacks" className="text-2xl">
                  Snacks to prepare
                </h2>
                <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                  {snacks.map(({ name, quantity }) => (
                    <li key={name} className="wrap-anywhere">
                      {quantity} × {name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {items.length === 0 ? <p className="text-haze">No seats are sold yet.</p> : <Seats items={items} show={show} />}
          </>
        )}
      </Loaded>
    </AdminPage>
  );
}
