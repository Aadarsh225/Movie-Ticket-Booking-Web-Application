import { useState } from 'react';
import { useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import { seatName } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import Input from '../../components/ui/Input.jsx';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

// Several people check tickets in at the same time.
const REFRESH_MS = 10_000;

function Seats({ items }) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [text, setText] = useState('');
  const missing = items.filter((seat) => !seat.checkedInAt);
  const wanted = text.trim().toLowerCase();
  const found = (onlyMissing ? missing : items).filter((seat) => [seat.label, seat.customer, seat.reference].some((value) => value.toLowerCase().includes(wanted)));
  return (
    <>
      <p className="mb-2">
        {items.length - missing.length} of {items.length} sold seats checked in
      </p>
      <div className="mb-4 space-y-3 print:hidden">
        <Input label="Seat, name or reference" type="search" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" className="max-w-sm" />
        <Checkbox label="Only seats not checked in yet" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.target.checked)} />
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
              <td>{seat.checkedInAt ? formatShowTime(seat.checkedInAt) : 'Not yet'}</td>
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
            {items.length === 0 ? <p className="text-haze">No seats are sold yet.</p> : <Seats items={items} />}
          </>
        )}
      </Loaded>
    </AdminPage>
  );
}
