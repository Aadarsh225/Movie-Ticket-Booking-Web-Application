import { useState } from 'react';
import { Link, useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import { statuses } from '../../components/bookings/status.js';
import Stars from '../../components/movies/Stars.jsx';
import { seatName } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import CopyButton from '../../components/ui/CopyButton.jsx';
import Input from '../../components/ui/Input.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatPrice, formatReleaseDate, formatShowDay, formatShowTime, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

const linkClass = 'font-semibold text-marquee underline underline-offset-4';

function CustomerBookings({ items, total, email }) {
  if (total === 0) return <p className="text-haze">No bookings yet.</p>;
  return (
    <>
      <Table label="Bookings" columns={['Reference', 'Showtime', 'Seats', 'Total', 'Status']}>
        {items.map((booking) => (
          <tr key={booking.id}>
            <td className="tracking-wider">
              <Link to={`/admin/bookings?q=${booking.reference}`} className={linkClass}>
                {booking.reference}
              </Link>
            </td>
            <td>
              {booking.movieTitle}
              <span className="block text-sm text-haze">
                {formatShowDay(booking.startsAt)}, {formatShowTime(booking.startsAt)}, {booking.cinemaName}
              </span>
            </td>
            <td>{booking.seats.map(seatName).join(', ')}</td>
            <td>{formatPrice(booking.total)}</td>
            <td className={statuses[booking.status].color}>{statuses[booking.status].label}</td>
          </tr>
        ))}
      </Table>
      {total > items.length && (
        <p className="mt-4">
          <Link to={`/admin/bookings?${new URLSearchParams({ q: email })}`} className={linkClass}>
            See all {total} bookings
          </Link>
        </p>
      )}
    </>
  );
}

function CustomerMessages({ items, total, email }) {
  if (total === 0) return <p className="text-haze">No messages yet.</p>;
  return (
    <>
      {items.some((message) => !message.answer) && (
        <p className="mb-4">
          <Link to={`/admin/messages?${new URLSearchParams({ q: email, state: 'waiting' })}`} className={linkClass}>
            Answer waiting messages
          </Link>
        </p>
      )}
      <ul className="space-y-4">
        {items.map((message) => (
          <li key={message.id} className="rounded-xl bg-midnight p-5">
            <p className="text-sm text-haze">Sent on {formatReleaseDate(indianDate(message.createdAt))}</p>
            <p className="mt-1 break-words whitespace-pre-line">{message.text}</p>
            {message.answer ? <p className="mt-4 border-l-4 border-marquee pl-4 break-words whitespace-pre-line">{message.answer}</p> : <p className="mt-3 text-marquee">Waiting for an answer</p>}
          </li>
        ))}
      </ul>
      {total > items.length && (
        <p className="mt-4">
          <Link to={`/admin/messages?${new URLSearchParams({ q: email })}`} className={linkClass}>
            See all {total} messages
          </Link>
        </p>
      )}
    </>
  );
}

function CustomerReviews({ items, total }) {
  if (!total) return <p className="text-haze">No reviews yet.</p>;
  return (
    <>
      <ul className="space-y-4">
        {items.map((review) => (
          <li key={review.id} className="rounded-xl bg-midnight p-5">
            <p className="flex flex-wrap items-center gap-x-3">
              <Stars rating={review.rating} />
              <Link to={`/movies/${review.movie.id}#reviews`} className={linkClass}>
                {review.movie.title}
              </Link>
              <span className="text-sm text-haze">{formatReleaseDate(indianDate(review.createdAt))}</span>
            </p>
            {review.text && <p className="mt-2 break-words whitespace-pre-line">{review.text}</p>}
          </li>
        ))}
      </ul>
      {total > items.length && (
        <p className="mt-4 text-haze">
          The latest {items.length} of {total} reviews.
        </p>
      )}
    </>
  );
}

function BlockCustomer({ user, onChanged }) {
  const [asking, setAsking] = useState(false);
  const notify = useToast();
  const blocked = Boolean(user.blockedAt);
  const label = blocked ? 'Unblock customer' : 'Block customer';

  function finish(saved) {
    notify(saved.blockedAt ? `${saved.name} is blocked.` : `${saved.name} is no longer blocked.`);
    onChanged();
  }

  return (
    <div className="mt-4">
      {blocked && <p className="mb-3 font-semibold text-blush">Blocked since {formatReleaseDate(indianDate(user.blockedAt))}</p>}
      <Button variant="secondary" onClick={() => setAsking(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={asking}
        title={`${label}?`}
        message={blocked ? `${user.name} will be able to book and write reviews again.` : `${user.name} will not be able to book, or to write, report or rate reviews. Paid tickets stay valid, and messages to you still arrive.`}
        confirmLabel={blocked ? 'Unblock' : 'Block'}
        send={() => api.put(`/admin/users/${user.id}/blocked`, { blocked: !blocked })}
        onClose={() => setAsking(false)}
        onDone={finish}
      />
    </div>
  );
}

function StaffNote({ user }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function save(event) {
    event.preventDefault();
    const note = new FormData(event.currentTarget).get('note');
    const saved = await submit(() => api.put(`/admin/users/${user.id}/note`, { note }));
    if (saved) notify(saved.staffNote ? 'The note was saved.' : 'The note was removed.');
  }

  return (
    <form onSubmit={save} className="mt-6 max-w-2xl space-y-3">
      <Input label="Note for staff" name="note" multiline rows={3} maxLength={1000} defaultValue={user.staffNote ?? ''} hint="Only administrators see this on the site, but it is part of the data the customer can download." />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" variant="secondary" loading={busy}>
        Save note
      </Button>
    </form>
  );
}

export default function Customer() {
  const { id } = useParams();
  const request = useApi(`/admin/users/${id}`);
  return (
    <AdminPage title={request.data?.name ?? 'Customer'}>
      <p className="mb-6">
        <Link to="/admin/users" className="text-haze underline underline-offset-4 hover:text-screen">
          All users
        </Link>
      </p>
      <Loaded request={request}>
        {(user) => (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="min-w-0 break-words">{user.email}</p>
              <CopyButton text={user.email} label="Copy email" />
            </div>
            <p className="text-haze">
              {user.role === 'admin' ? 'Administrator' : 'Customer'} since {formatReleaseDate(indianDate(user.createdAt))}
            </p>
            {user.lastShowAt && <p className="text-haze">Last show with a paid ticket: {formatReleaseDate(indianDate(user.lastShowAt))}</p>}
            {user.nextShowAt && <p className="text-haze">Next show with a paid ticket: {formatReleaseDate(indianDate(user.nextShowAt))}</p>}
            {user.role === 'user' && <BlockCustomer user={user} onChanged={request.reload} />}
            <StaffNote user={user} />
            <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl bg-midnight p-6 sm:max-w-3xl sm:grid-cols-4">
              {[
                ['Paid in total', formatPrice(user.spent)],
                ['Paid bookings', user.paidBookings],
                ['Cancelled after paying', user.cancelledBookings],
                ['Did not come', user.missedBookings],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-haze">{label}</dt>
                  <dd className="font-display text-4xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-haze">Refunded and unpaid bookings are not in what was paid. Showtimes that the cinema cancelled are left out. A customer did not come when the show is over and the ticket was never checked in.</p>
            <h2 className="mt-10 mb-4 text-3xl">Latest bookings</h2>
            <CustomerBookings {...user.bookings} email={user.email} />
            <h2 className="mt-10 mb-4 text-3xl">Reviews</h2>
            <CustomerReviews {...user.reviews} />
            <h2 className="mt-10 mb-4 text-3xl">Messages</h2>
            <CustomerMessages {...user.messages} email={user.email} />
          </>
        )}
      </Loaded>
    </AdminPage>
  );
}
