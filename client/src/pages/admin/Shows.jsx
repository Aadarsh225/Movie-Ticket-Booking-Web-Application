import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import PricesForm from '../../components/admin/PricesForm.jsx';
import RepeatShowsForm, { RepeatWeekForm } from '../../components/admin/RepeatShowsForm.jsx';
import { EditShowForm, NewShowForm } from '../../components/admin/ShowForm.jsx';
import QuickDates from '../../components/ui/QuickDates.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatPrice, formatShowDay, formatShowTime, indianDate } from '../../lib/format.js';
import { describeVersion, formats } from '../../lib/formats.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';

const DAY = 24 * 60 * 60 * 1000;

const nameOf = (show) => `${show.movie.title}, ${formatShowDay(show.startsAt)}, ${formatShowTime(show.startsAt)}`;

function MovieFilter({ id, onClear }) {
  const { data: movie } = useApi(`/admin/movies/${encodeURIComponent(id)}`);
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-midnight p-4">
      <p className="min-w-0 wrap-anywhere">Only showtimes of {movie ? <strong>{movie.title}</strong> : 'one film'}</p>
      <Button variant="secondary" onClick={onClear}>
        Show all films
      </Button>
    </div>
  );
}

export default function Shows() {
  const { values, page, query, change, goTo } = useListParams(['date', 'cinemaId', 'movieId', 'format']);
  const shows = useApi(`/admin/shows?${query}`);
  const cinemas = useApi('/admin/cinemas');
  const notify = useToast();
  // { type: 'add' | 'repeat' | 'week' | 'prices' | 'copy' | 'edit' | 'cancel' | 'cancel-day' | 'delete', show }
  const [dialog, setDialog] = useState({});
  const close = () => setDialog({});

  const cinemaOptions = [['', 'All cinemas'], ...(cinemas.data?.items ?? []).map((cinema) => [cinema.id, `${cinema.name}, ${cinema.city}`])];

  // Only offered when the list shows exactly what would be cancelled.
  const canCancelDay = values.date && values.cinemaId && !values.movieId && !values.format;
  const dayAtCinema = canCancelDay && `${cinemaOptions.find(([id]) => id === values.cinemaId)?.[1] ?? 'this cinema'} on ${formatShowDay(`${values.date}T12:00:00+05:30`)}`;

  const now = new Date();
  const [today, tomorrow] = [indianDate(now), indianDate(new Date(now.getTime() + DAY))];

  function finish(message) {
    close();
    notify(message);
    shows.reload();
  }

  return (
    <AdminPage
      title="Showtimes"
      actions={
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setDialog({ type: 'repeat' })}>
            Repeat a day
          </Button>
          <Button variant="secondary" onClick={() => setDialog({ type: 'week' })}>
            Repeat a week
          </Button>
          <Button variant="secondary" onClick={() => setDialog({ type: 'prices' })}>
            Change prices
          </Button>
          <Button onClick={() => setDialog({ type: 'add' })}>Add showtime</Button>
        </div>
      }
    >
      {values.movieId && <MovieFilter key={values.movieId} id={values.movieId} onClear={() => change({ movieId: '' })} />}
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Input label="Date" type="date" value={values.date} onChange={(event) => change({ date: event.target.value })} />
        <QuickDates choices={[['Today', today, today], ['Tomorrow', tomorrow, tomorrow]]} from={values.date} to={values.date} onChoose={({ from }) => change({ date: from })} />
        <Select
          label="Cinema"
          value={values.cinemaId}
          onChange={(event) => change({ cinemaId: event.target.value })}
          options={cinemaOptions}
        />
        <Select label="Format" value={values.format} onChange={(event) => change({ format: event.target.value })} options={[['', 'Any format'], ...formats.map((format) => [format, format])]} />
        {(values.date || values.cinemaId || values.format) && (
          <Button variant="quiet" onClick={() => change({ date: '', cinemaId: '', format: '' })}>
            Clear filters
          </Button>
        )}
        <DownloadButton path="/admin/shows/export" name="showtimes" filters={values} />
        {canCancelDay && (
          <Button variant="quiet" onClick={() => setDialog({ type: 'cancel-day' })}>
            Cancel this whole day
          </Button>
        )}
      </div>
      <Loaded request={shows}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.format ? 'There are no showtimes with these filters.' : values.date ? 'There are no showtimes on this date.' : 'There are no upcoming showtimes.'}</p>
          ) : (
            <>
              <Table label="Showtimes" columns={['Time', 'Movie', 'Cinema', 'Sold', 'Prices', 'Change']}>
                {items.map((show) => (
                  <tr key={show.id}>
                    <td className="whitespace-nowrap">
                      {formatShowDay(show.startsAt)}
                      <br />
                      {formatShowTime(show.startsAt)} to {formatShowTime(show.endsAt)}
                      {show.cancelledAt && <strong className="block text-blush">Cancelled</strong>}
                    </td>
                    <td>
                      {show.movie.title}
                      <span className="block text-sm text-haze">{describeVersion(show)}</span>
                      {show.note && <span className="block text-sm">{show.note}</span>}
                    </td>
                    <td>
                      {show.cinema.name}, {show.screen.name}
                    </td>
                    <td className="whitespace-nowrap">
                      <Link to={`/admin/bookings?showId=${show.id}`} aria-label={`${show.soldSeats} of ${show.seatCount}, bookings for ${nameOf(show)}`} className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                        {show.soldSeats} of {show.seatCount}
                      </Link>
                      {!show.cancelledAt && (
                        <Link to={`/admin/shows/${show.id}/door`} aria-label={`Door list for ${nameOf(show)}`} className="flex min-h-11 w-fit items-center underline underline-offset-4">
                          Door list
                        </Link>
                      )}
                      {show.waiting > 0 && <span className="block text-sm text-marquee">{show.waiting} waiting for a seat</span>}
                    </td>
                    <td>{['standard', 'premium', 'recliner'].map((category) => formatPrice(show.prices[category])).join(', ')}</td>
                    <td>
                      <div className="flex gap-2">
                        {!show.cancelledAt && (
                          <Button variant="secondary" aria-label={`Edit ${nameOf(show)}`} onClick={() => setDialog({ type: 'edit', show })}>
                            Edit
                          </Button>
                        )}
                        <Button variant="secondary" aria-label={`Copy ${nameOf(show)}`} onClick={() => setDialog({ type: 'copy', show })}>
                          Copy
                        </Button>
                        {!show.cancelledAt && new Date(show.startsAt) > new Date() && (
                          <Button variant="secondary" aria-label={`Cancel ${nameOf(show)}`} onClick={() => setDialog({ type: 'cancel', show })}>
                            Cancel
                          </Button>
                        )}
                        <Button variant="secondary" aria-label={`Delete ${nameOf(show)}`} onClick={() => setDialog({ type: 'delete', show })}>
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
      <Modal open={dialog.type === 'add'} title="Add showtime" onClose={close}>
        <NewShowForm onSaved={() => finish('The showtime was added.')} />
      </Modal>
      <Modal open={dialog.type === 'copy'} title="Copy showtime" onClose={close}>
        {dialog.type === 'copy' && <NewShowForm like={dialog.show} onSaved={() => finish('The showtime was added.')} />}
      </Modal>
      <Modal open={dialog.type === 'repeat'} title="Repeat a day" onClose={close}>
        <RepeatShowsForm date={values.date} cinemaId={values.cinemaId} cinemaOptions={cinemaOptions} onDone={finish} />
      </Modal>
      <Modal open={dialog.type === 'week'} title="Repeat a week" onClose={close}>
        {values.date ? (
          <RepeatShowsForm week date={values.date} cinemaId={values.cinemaId} cinemaOptions={cinemaOptions} onDone={finish} />
        ) : (
          <RepeatWeekForm cinemaId={values.cinemaId} cinemaOptions={cinemaOptions} onDone={finish} />
        )}
      </Modal>
      <Modal open={dialog.type === 'prices'} title="Change prices" onClose={close}>
        <PricesForm date={values.date} cinemaId={values.cinemaId} movieId={values.movieId} cinemaOptions={cinemaOptions} onDone={finish} />
      </Modal>
      <Modal open={dialog.type === 'edit'} title="Edit showtime" onClose={close}>
        {dialog.type === 'edit' && <EditShowForm show={dialog.show} onSaved={() => finish('The showtime was saved.')} />}
      </Modal>
      <ConfirmDialog
        open={dialog.type === 'cancel'}
        title="Cancel showtime?"
        message={dialog.show && `${nameOf(dialog.show)} will no longer take place. Everyone with a booking (${dialog.show.soldSeats} sold ${dialog.show.soldSeats === 1 ? 'seat' : 'seats'}) gets a full refund and an email. This cannot be undone.`}
        confirmLabel="Cancel showtime"
        send={() => api.post(`/admin/shows/${dialog.show.id}/cancel`)}
        onClose={close}
        onDone={() => finish('The showtime was cancelled.')}
      />
      <ConfirmDialog
        open={dialog.type === 'cancel-day'}
        title="Cancel the whole day?"
        message={`Every showtime at ${dayAtCinema} that has not begun will no longer take place. Everyone with a booking gets a full refund and an email. This cannot be undone.`}
        confirmLabel="Cancel all showtimes"
        send={() => api.post('/admin/shows/cancel-day', { date: values.date, cinemaId: values.cinemaId })}
        onClose={close}
        onDone={({ cancelled }) => finish(cancelled === 1 ? '1 showtime was cancelled.' : `${cancelled} showtimes were cancelled.`)}
      />
      <ConfirmDialog
        open={dialog.type === 'delete'}
        title="Delete showtime?"
        message={dialog.show && `${nameOf(dialog.show)} will be deleted. A showtime with bookings cannot be deleted, only cancelled.`}
        confirmLabel="Delete showtime"
        send={() => api.delete(`/admin/shows/${dialog.show.id}`)}
        onClose={close}
        onDone={() => finish('The showtime was deleted.')}
      />
    </AdminPage>
  );
}
