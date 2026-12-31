import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import StaffButton from '../../components/admin/StaffButton.jsx';
import Table from '../../components/admin/Table.jsx';
import { statuses } from '../../components/bookings/status.js';
import { seatName } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import QuickDates from '../../components/ui/QuickDates.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatPrice, formatShowDay, formatShowTime, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const statusOptions = [['', 'Any status'], ...Object.entries(statuses).map(([value, { label }]) => [value, label])];
const orderOf = (snacks) => snacks.map((snack) => `${snack.quantity} × ${snack.name}`).join(', ');
const refundLabels = { due: 'Refund due', done: 'Refunded' };

function actionFor({ status, refund }) {
  if (refund === 'due') return 'Retry refund';
  if (status === 'confirmed') return 'Cancel and refund';
  return status === 'pending' ? 'Cancel' : null;
}

// Says which showtime the list is about, with a way back to all bookings.
function ShowFilter({ id, onClear }) {
  const { data: show } = useApi(`/admin/shows/${encodeURIComponent(id)}`);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-midnight p-4">
      <p>
        {show ? (
          <>
            <strong>{show.movie.title}</strong>, {formatShowDay(show.startsAt)}, {formatShowTime(show.startsAt)}, {show.cinema.name}, {show.screen.name}: {show.soldSeats} of {show.seatCount} seats sold
          </>
        ) : (
          'Bookings for one showtime'
        )}
      </p>
      <Button variant="secondary" to={`/admin/shows/${id}/door`}>
        Door list
      </Button>
      <Button variant="secondary" onClick={onClear}>
        Show all bookings
      </Button>
    </div>
  );
}

const DAY = 24 * 60 * 60 * 1000;

export default function Bookings() {
  const { values, page, query, change, goTo } = useListParams(['q', 'status', 'showId', 'refund', 'date', 'snacks', 'reason', 'cinemaId', 'promo', 'sort']);
  const cinemas = useApi('/admin/cinemas');
  const bookings = useApi(`/admin/bookings?${query}`);
  const now = new Date();
  const [today, tomorrow] = [indianDate(now), indianDate(new Date(now.getTime() + DAY))];
  const notify = useToast();
  const [chosen, setChosen] = useState(null);

  function finishCheckIn({ reference, seats }) {
    notify(`${reference} is checked in: ${seats.length} ${seats.length === 1 ? 'seat' : 'seats'}.`);
    bookings.reload();
  }

  function finishUndo({ reference }) {
    notify(`${reference} is no longer checked in.`);
    bookings.reload();
  }

  function finishSnacks({ reference, snacks }) {
    notify(`${reference}: hand over ${orderOf(snacks)}.`);
    bookings.reload();
  }

  function finish({ reference, refund }) {
    if (refund === 'due') notify(`${reference} is cancelled, but the refund did not go through. Try the refund again.`, 'error');
    else notify(refund === 'done' ? `${reference} was cancelled and refunded.` : `${reference} was cancelled.`);
    bookings.reload();
  }

  return (
    <AdminPage title="Bookings" actions={<DownloadButton path="/admin/bookings/export" name="bookings" filters={values} />}>
      {values.showId && <ShowFilter key={values.showId} id={values.showId} onClear={() => change({ showId: '' })} />}
      {values.promo && (
        <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-midnight p-4">
          <p>
            Only bookings with the promo code <strong className="tracking-wider">{values.promo}</strong>
          </p>
          <Button variant="secondary" onClick={() => change({ promo: '' })}>
            Show bookings with any code or none
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-x-4">
        <SearchForm label="Reference, name or email" value={values.q} onSearch={(q) => change({ q })} />
        <Select label="Status" value={values.status} onChange={(event) => change({ status: event.target.value })} options={statusOptions} className="mb-6" />
        <Select label="Cinema" value={values.cinemaId} onChange={(event) => change({ cinemaId: event.target.value })} options={[['', 'All cinemas'], ...(cinemas.data?.items ?? []).map((cinema) => [cinema.id, `${cinema.name}, ${cinema.city}`])]} className="mb-6" />
        <Input label="Day of the show" type="date" value={values.date} onChange={(event) => change({ date: event.target.value })} className="mb-6" />
        <Select
          label="Sort by"
          value={values.sort}
          onChange={(event) => change({ sort: event.target.value })}
          options={[
            ['', 'Newest first'],
            ['total', 'Highest total first'],
          ]}
          className="mb-6"
        />
      </div>
      <div className="-mt-6 mb-6">
        <QuickDates choices={[['Shows today', today, today], ['Shows tomorrow', tomorrow, tomorrow]]} from={values.date} to={values.date} onChoose={({ from }) => change({ date: from })} />
      </div>
      <div className="-mt-3 mb-4 flex flex-wrap gap-x-6">
        <Checkbox label="Only snacks still to hand over" checked={values.snacks === 'waiting'} onChange={(event) => change({ snacks: event.target.checked ? 'waiting' : '' })} />
        <Checkbox label="Only refunds that have not gone through" checked={values.refund === 'due'} onChange={(event) => change({ refund: event.target.checked ? 'due' : '' })} />
        <Checkbox label="Only with a reason for cancelling" checked={values.reason === 'given'} onChange={(event) => change({ reason: event.target.checked ? 'given' : '' })} />
      </div>
      <Loaded request={bookings}>
        {({ items, pages, total, paid }) =>
          items.length === 0 ? (
            <p className="text-haze">{Object.values(values).some(Boolean) ? 'No booking matches these filters.' : 'There are no bookings yet.'}</p>
          ) : (
            <>
              <p className="mb-4">
                {total} {total === 1 ? 'booking' : 'bookings'}
                {paid > 0 && `, ${formatPrice(paid)} paid`}
              </p>
              <Table label="Bookings" columns={['Reference', 'Customer', 'Showtime', 'Seats and snacks', 'Total', 'Status', 'Change']}>
                {items.map((booking) => {
                  const action = actionFor(booking);
                  return (
                    <tr key={booking.id}>
                      <td className="tracking-wider">{booking.reference}</td>
                      <td>
                        <Link to={`/admin/users/${booking.user.id}`} className="font-semibold text-marquee underline underline-offset-4">
                          {booking.user.name}
                        </Link>
                        <span className="block text-sm break-all text-haze">{booking.user.email}</span>
                      </td>
                      <td>
                        {booking.movieTitle}
                        <span className="block text-sm text-haze">
                          {formatShowDay(booking.startsAt)}, {formatShowTime(booking.startsAt)}, {booking.cinemaName}, {booking.screenName}
                        </span>
                      </td>
                      <td>
                        {booking.seats.map(seatName).join(', ')}
                        {booking.snacks.length > 0 && <span className="block text-sm text-haze">{orderOf(booking.snacks)}</span>}
                      </td>
                      <td>{formatPrice(booking.total)}</td>
                      <td className={statuses[booking.status].color}>
                        {statuses[booking.status].label}
                        {booking.checkedInAt && <span className="block text-sm">Checked in {formatShowTime(booking.checkedInAt)}</span>}
                        {booking.snacksGivenAt && <span className="block text-sm">Snacks collected {formatShowTime(booking.snacksGivenAt)}</span>}
                        {booking.refund && <span className="block text-sm">{refundLabels[booking.refund]}</span>}
                        {booking.cancelReason && <span className="block max-w-48 text-sm break-words">Reason: {booking.cancelReason}</span>}
                      </td>
                      <td className="space-y-2">
                        {booking.status === 'confirmed' && !booking.checkedInAt && <StaffButton booking={booking} path="check-in" label="Check in" onDone={finishCheckIn} />}
                        {booking.checkedInAt && <StaffButton booking={booking} path="undo-check-in" label="Undo check-in" variant="secondary" onDone={finishUndo} />}
                        {booking.status === 'confirmed' && booking.snacks.length > 0 && !booking.snacksGivenAt && <StaffButton booking={booking} path="give-snacks" label="Give snacks" onDone={finishSnacks} />}
                        {action && (
                          <Button variant="secondary" className="whitespace-nowrap" aria-label={`${action}: ${booking.reference}`} onClick={() => setChosen(booking)}>
                            {action}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <ConfirmDialog
        open={Boolean(chosen)}
        title={chosen?.refund === 'due' ? 'Retry the refund?' : 'Cancel this booking?'}
        message={
          chosen &&
          (chosen.status === 'pending'
            ? `${chosen.reference} is not paid yet. Its seats will be released.`
            : `${formatPrice(chosen.total)} will be returned to ${chosen.user.name}.${chosen.status === 'confirmed' ? ' The seats will be released. This cannot be undone.' : ''}`)
        }
        confirmLabel={chosen && actionFor(chosen)}
        send={() => api.post(`/admin/bookings/${chosen.id}/cancel`)}
        onClose={() => setChosen(null)}
        onDone={finish}
      />
    </AdminPage>
  );
}
