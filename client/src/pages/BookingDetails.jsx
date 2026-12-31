import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import Countdown from '../components/bookings/Countdown.jsx';
import EmailTicket from '../components/bookings/EmailTicket.jsx';
import HallPlan from '../components/bookings/HallPlan.jsx';
import PaymentDialog from '../components/bookings/PaymentDialog.jsx';
import PromoForm from '../components/bookings/PromoForm.jsx';
import SnackPicker from '../components/bookings/SnackPicker.jsx';
import { CANCEL_UNTIL_MS, CHECK_IN_FROM_MS, statuses } from '../components/bookings/status.js';
import TicketCode from '../components/bookings/TicketCode.jsx';
import Poster from '../components/movies/Poster.jsx';
import ShareButton from '../components/movies/ShareButton.jsx';
import { categories, seatName } from '../components/seats/categories.js';
import Button from '../components/ui/Button.jsx';
import CopyButton from '../components/ui/CopyButton.jsx';
import CallLink from '../components/ui/CallLink.jsx';
import MapLink from '../components/ui/MapLink.jsx';
import Input from '../components/ui/Input.jsx';
import Modal from '../components/ui/Modal.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { api, describeError } from '../lib/api.js';
import { calendarFile, googleCalendarUrl } from '../lib/calendar.js';
import { saveFile } from '../lib/download.js';
import { formatPrice, formatShowDay, formatShowTime } from '../lib/format.js';
import { describeVersion } from '../lib/formats.js';
import { useApi } from '../lib/useApi.js';

const headings = {
  pending: ['Review your booking', 'Your seats are held for you until the time runs out.'],
  confirmed: ['Your booking is confirmed', 'Show the booking reference at the cinema.'],
  cancelled: ['This booking was cancelled', 'The seats have been released.'],
  expired: ['This booking has expired', 'The seats were not paid for in time and have been released.'],
};

// A refund explains more than the status does.
const refundMessages = {
  due: 'Your payment is being refunded in full.',
  done: 'Your payment was refunded in full.',
};

function Fact({ label, children }) {
  return (
    <div>
      <dt className="text-sm text-haze">{label}</dt>
      <dd className="font-medium wrap-anywhere">{children}</dd>
    </div>
  );
}

// Only a film or cinema that is still listed has a page to go to.
function PageLink({ to, isListed, children }) {
  if (!isListed) return children;
  return (
    <Link to={to} className="underline decoration-seam underline-offset-4 hover:decoration-current">
      {children}
    </Link>
  );
}

// For friends. Never the reference: whoever has it can use the ticket.
function describePlan({ movieTitle, startsAt, cinemaName, cinemaAddress, screenName, seats }) {
  const labels = seats.map((seat) => seat.label).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return `I am going to see ${movieTitle} on ${formatShowDay(startsAt)}, ${formatShowTime(startsAt)}, at ${cinemaName}, ${cinemaAddress}. I sit in ${screenName}, ${labels.length === 1 ? 'seat' : 'seats'} ${labels.join(', ')}. Book a seat near me:`;
}

export default function BookingDetails() {
  const { id } = useParams();
  const { data: loaded, error, loading, reload } = useApi(`/bookings/${encodeURIComponent(id)}`);
  // The booking as it came back from a change on this page, until it is loaded again.
  const [changed, setChanged] = useState({});
  const booking = changed.from === loaded ? (changed.booking ?? loaded) : loaded;
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [paying, setPaying] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();

  if (loading) {
    return (
      <div role="status" className="mx-auto max-w-4xl px-4 py-12">
        <span className="sr-only">Loading the booking</span>
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (error?.status === 404 || error?.status === 400) {
    return (
      <EmptyState page title="Booking not found" message="Check that you are signed in with the account that made it.">
        <Button to="/movies">Browse movies</Button>
      </EmptyState>
    );
  }
  if (error) return <ErrorState page message={error.message} onRetry={reload} />;

  const [title, usual] = headings[booking.status];
  const refunded = (booking.status !== 'confirmed' && refundMessages[booking.refund]) || usual;
  const message = booking.showCancelled ? `The cinema cancelled this showtime. ${refunded}` : refunded;
  const checkInFrom = booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && new Date(booking.startsAt) - CHECK_IN_FROM_MS;
  const cancelUntil = booking.status === 'confirmed' && booking.canCancel && new Date(booking.startsAt) - CANCEL_UNTIL_MS;
  const showPath = `/shows/${booking.showId}`;

  async function cancel(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason');
    const path = `/bookings/${booking.id}/cancel`;
    setCancelling(true);
    try {
      const { data } = await (reason ? api.post(path, { reason }) : api.post(path));
      notify(data.refund ? 'Booking cancelled. Your payment is refunded.' : 'Booking cancelled');
    } catch (failure) {
      notify(describeError(failure).message, 'error');
    }
    setCancelling(false);
    setConfirming(false);
    reload();
  }

  function showSnacks(saved) {
    if (booking.promoCode && !saved.promoCode) notify(`${booking.promoCode} was removed, because the booking is now below its minimum price.`, 'error');
    setChanged({ from: loaded, booking: saved });
  }

  function closePayment() {
    setPaying(false);
    // Something may have been recorded even when the last answer was an error.
    reload();
  }

  function finishPayment(result) {
    if (result.status === 'confirmed') notify('Payment received');
    else notify('These seats were no longer available, so your payment is refunded.', 'error');
    closePayment();
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <title>{`${title} | Movie Ticket Booking`}</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">{title}</h1>
      <p className="mt-3 text-haze">{message}</p>
      {cancelUntil && (
        <p className="text-haze print:hidden">
          You can cancel for a full refund until {formatShowDay(cancelUntil)}, {formatShowTime(cancelUntil)}.
        </p>
      )}

      {booking.status === 'pending' && (
        <p className="mt-6 flex items-baseline gap-3">
          <Countdown key={booking.secondsLeft} seconds={booking.secondsLeft} onEnd={reload} />
          <span>left to complete this booking</span>
        </p>
      )}

      <article className="mt-8 flex flex-col gap-6 rounded-xl bg-midnight p-5 sm:flex-row sm:p-7">
        <Poster movie={{ title: booking.movieTitle, posterUrl: booking.moviePosterUrl }} className="w-32 shrink-0 self-start sm:w-44" />
        <div className="min-w-0 flex-1">
          <h2 className="text-4xl">
            <PageLink to={`/movies/${booking.movieId}`} isListed={booking.isFilmListed}>
              {booking.movieTitle}
            </PageLink>
          </h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <Fact label="Showtime">
              {formatShowDay(booking.startsAt)}, {formatShowTime(booking.startsAt)}
              <span className="block font-normal text-haze">Ends about {formatShowTime(booking.endsAt)}</span>
              {checkInFrom && (
                <span className="block font-normal text-haze">
                  Check-in from {formatShowDay(checkInFrom) !== formatShowDay(booking.startsAt) && `${formatShowDay(checkInFrom)}, `}
                  {formatShowTime(checkInFrom)}
                </span>
              )}
              {booking.note && <span className="block text-marquee">{booking.note}</span>}
            </Fact>
            <Fact label="Booking reference">
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="tracking-wider">{booking.reference}</span>
                <CopyButton text={booking.reference} className="print:hidden" />
              </span>
            </Fact>
            <Fact label="Cinema">
              <PageLink to={`/cinemas/${booking.cinemaId}`} isListed={booking.isCinemaListed}>
                {booking.cinemaName}
              </PageLink>
              , {booking.screenName}, {describeVersion(booking)}
              <span className="block font-normal text-haze">{booking.cinemaAddress}</span>
              {booking.status === 'confirmed' && (
                <>
                  {booking.cinemaNotice && new Date(booking.startsAt) > new Date() && <span className="mt-1 block text-marquee">{booking.cinemaNotice}</span>}
                  <span className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                    <CopyButton text={`${booking.cinemaName}, ${booking.cinemaAddress}`} label="Copy address" className="print:hidden" />
                    <MapLink place={`${booking.cinemaName}, ${booking.cinemaAddress}`} />
                    <CallLink phone={booking.cinemaPhone} />
                  </span>
                </>
              )}
            </Fact>
            <Fact label="Status">
              <span className={statuses[booking.status].color}>{statuses[booking.status].label}</span>
            </Fact>
          </dl>
          <ul aria-label="Seats" className="mt-6 space-y-1 border-t border-seam pt-4">
            {booking.seats
              .toSorted((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))
              .map((seat) => (
                <li key={seat.label} className="flex justify-between">
                  <span>
                    Seat {seatName(seat)}, {categories[seat.category].label}
                  </span>
                  <span className="text-haze">{formatPrice(seat.price)}</span>
                </li>
              ))}
          </ul>
          {booking.snacks.length > 0 && (
            <ul aria-label="Snacks" className="mt-1 space-y-1">
              {booking.snacks.map((snack) => (
                <li key={snack.snackId} className="flex justify-between">
                  <span>
                    {snack.quantity} × {snack.name}
                  </span>
                  <span className="text-haze">{formatPrice(snack.price * snack.quantity)}</span>
                </li>
              ))}
            </ul>
          )}
          {booking.snacksGivenAt && <p className="mt-1 text-haze">The snacks were collected.</p>}
          {booking.promoCode && (
            <p className="mt-1 flex justify-between text-exit">
              <span>Promo code {booking.promoCode}</span>
              <span>−{formatPrice(booking.discount)}</span>
            </p>
          )}
          <p aria-live="polite" className="mt-3 flex items-baseline justify-between border-t border-seam pt-3">
            Total <strong className="font-display text-4xl leading-none">{formatPrice(booking.total)}</strong>
          </p>
          {/* Rounded up to a paisa, so that the shares always cover the total. */}
          {booking.seats.length > 1 && ['pending', 'confirmed'].includes(booking.status) && <p className="mt-1 text-right text-haze">Shared equally: {formatPrice(Math.ceil(booking.total / booking.seats.length))} each</p>}
        </div>
      </article>

      {booking.status === 'pending' && <SnackPicker booking={booking} onChanged={showSnacks} />}
      {booking.status === 'pending' && (
        <PromoForm
          booking={booking}
          onApplied={({ promoCode, discount }) => {
            notify(`${promoCode} saves you ${formatPrice(discount)}.`);
            reload();
          }}
          onRemoved={(saved) => {
            notify(`${booking.promoCode} was removed.`);
            setChanged({ from: loaded, booking: saved });
          }}
        />
      )}

      {booking.status === 'confirmed' && <TicketCode booking={booking} />}

      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        {booking.status === 'confirmed' && (
          <Button variant="secondary" onClick={() => window.print()}>
            Print ticket
          </Button>
        )}
        {booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && (
          <Button variant="secondary" onClick={() => saveFile(`booking-${booking.reference}.ics`, 'text/calendar', calendarFile([booking]))}>
            Add to calendar
          </Button>
        )}
        {booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && (
          <a href={googleCalendarUrl(booking)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
            Add to Google Calendar (opens in a new tab)
          </a>
        )}
        {booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && <EmailTicket booking={booking} />}
        {booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && <ShareButton label="Tell friends" title={booking.movieTitle} text={describePlan(booking)} url={`${window.location.origin}${showPath}`} />}
        {booking.status === 'confirmed' && booking.isFilmListed && new Date(booking.startsAt) > new Date() && (
          <>
            <HallPlan booking={booking} />
            <Button variant="secondary" to={showPath}>
              Book more seats
            </Button>
          </>
        )}
        {booking.status === 'confirmed' && booking.isFilmListed && new Date(booking.endsAt) < new Date() && <Button to={`/movies/${booking.movieId}#reviews`}>Rate this film</Button>}
        {booking.status === 'pending' && (
          <>
            <Button onClick={() => setPaying(true)}>Pay {formatPrice(booking.total)}</Button>
            <Button variant="secondary" onClick={() => navigate(`${showPath}?seats=${booking.seats.map((seat) => seat.label).join(',')}`)}>
              Change seats
            </Button>
          </>
        )}
        {booking.canCancel && (
          <Button variant="quiet" onClick={() => setConfirming(true)}>
            Cancel booking
          </Button>
        )}
        {(booking.status === 'expired' || booking.status === 'cancelled') && !booking.showCancelled && new Date(booking.startsAt) > new Date() && <Button to={showPath}>Choose seats again</Button>}
        {(booking.status === 'expired' || booking.status === 'cancelled') && booking.isFilmListed && (
          <Button variant="secondary" to={`/movies/${booking.movieId}`}>
            See other showtimes
          </Button>
        )}
        <Button variant="quiet" to={`/help?${new URLSearchParams({ booking: booking.reference })}`}>
          Get help
        </Button>
      </div>

      <PaymentDialog open={paying && booking.status === 'pending'} booking={booking} onClose={closePayment} onSettled={finishPayment} />
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Cancel this booking?">
        <p>
          Your seats will be released and someone else can book them.
          {booking.status === 'confirmed' && ` ${formatPrice(booking.total)} will be refunded to you.`}
        </p>
        <form onSubmit={cancel}>
          {booking.status === 'confirmed' && <Input label="Why are you cancelling?" name="reason" maxLength={200} autoComplete="off" hint="Optional. Only the staff read it." className="mt-5" />}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep booking
            </Button>
            <Button type="submit" loading={cancelling}>
              Cancel booking
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
