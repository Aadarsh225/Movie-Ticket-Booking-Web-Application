import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { CANCEL_UNTIL_MS } from '../components/bookings/status.js';
import ShareButton from '../components/movies/ShareButton.jsx';
import BestSeats from '../components/seats/BestSeats.jsx';
import { seatLabel } from '../components/seats/categories.js';
import OtherTimes from '../components/seats/OtherTimes.jsx';
import PriceSummary from '../components/seats/PriceSummary.jsx';
import SeatMap, { SeatLegend } from '../components/seats/SeatMap.jsx';
import SoldOut from '../components/seats/SoldOut.jsx';
import Button from '../components/ui/Button.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { useUser } from '../context/user-context.js';
import { api, describeError } from '../lib/api.js';
import { certificates } from '../lib/certificates.js';
import { formatRuntime, formatShowDay, formatShowTime } from '../lib/format.js';
import { describeVersion } from '../lib/formats.js';
import { useApi } from '../lib/useApi.js';

const MAX_SEATS = 10;
const REFRESH_MS = 5000;

export default function SeatSelection() {
  const { id } = useParams();
  // The key starts a fresh selection when the address changes to another show.
  return <SeatSelectionForShow key={id} showId={id} path={`/shows/${encodeURIComponent(id)}`} />;
}

function SeatSelectionForShow({ showId, path }) {
  const show = useApi(path);
  const seats = useApi(`${path}/seats`, { refreshMs: REFRESH_MS, onData: receiveSeats });
  const notify = useToast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { status } = useUser();
  const [params, setParams] = useSearchParams();
  // Seats chosen before signing in, or before the page was loaded again, come back in the address.
  const [toRestore, setToRestore] = useState(() => params.get('seats')?.split(',') ?? []);
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  // Null until the seats of the address are chosen, so that they are not lost before.
  const chosen = seats.data && toRestore.length === 0 ? seats.data.items.filter((seat) => selectedIds.includes(seat.id)).map(seatLabel).join(',') : null;

  useEffect(() => {
    if (chosen === null || chosen === (params.get('seats') ?? '')) return;
    setParams(chosen ? { seats: chosen } : {}, { replace: true, preventScrollReset: true });
  }, [chosen, params, setParams]);

  function receiveSeats({ items }) {
    if (toRestore.length > 0) {
      const wanted = items.filter((seat) => seat.available && toRestore.includes(seatLabel(seat)));
      setSelectedIds(wanted.slice(0, MAX_SEATS).map((seat) => seat.id));
      setToRestore([]);
      return;
    }
    const lost = items.filter((seat) => !seat.available && selectedIds.includes(seat.id));
    if (lost.length === 0) return;
    setSelectedIds(selectedIds.filter((id) => !lost.some((seat) => seat.id === id)));
    notify(`Just taken by someone else: ${lost.map(seatLabel).join(', ')}. Choose another seat.`, 'error');
  }

  function toggle(seat) {
    if (selectedIds.includes(seat.id)) setSelectedIds(selectedIds.filter((id) => id !== seat.id));
    else if (selectedIds.length === MAX_SEATS) notify(`You can choose up to ${MAX_SEATS} seats in one booking.`, 'error');
    else setSelectedIds([...selectedIds, seat.id]);
  }

  async function book(selected) {
    if (status === 'signed-out') {
      const back = `${window.location.origin}${pathname}?seats=${selected.map(seatLabel).join(',')}`;
      navigate(`/sign-in?${new URLSearchParams({ redirect_url: back })}`);
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post('/bookings', { showId, seatIds: selectedIds });
      navigate(`/bookings/${data.id}`);
    } catch (failure) {
      const { code, message, details } = describeError(failure);
      notify(message, 'error');
      if (code === 'SEATS_TAKEN') {
        setSelectedIds(selected.filter((seat) => !details.seats.includes(seatLabel(seat))).map((seat) => seat.id));
        seats.reload();
      }
      setSaving(false);
    }
  }

  const error = show.error ?? seats.error;
  if (error?.status === 404 || error?.status === 400) {
    return (
      <EmptyState page title="Showtime not available" message="It may have started or been withdrawn. Choose another one.">
        <Button to="/movies?section=now-showing">See what is showing</Button>
      </EmptyState>
    );
  }
  if (error) {
    return (
      <ErrorState page
        message={error.message}
        onRetry={() => {
          show.reload();
          seats.reload();
        }}
      />
    );
  }
  if (show.loading || seats.loading) {
    return (
      <div role="status" className="mx-auto max-w-4xl px-4 py-12">
        <span className="sr-only">Loading seats</span>
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="mt-10 h-96" />
      </div>
    );
  }

  const { movie, cinema, screen, startsAt, endsAt, prices } = show.data;
  // Kept up to date by the seats, which are loaded again all the time.
  const wait = new Date(startsAt) - new Date();
  const isSoldOut = !seats.data.items.some((seat) => seat.available);
  const selected = seats.data.items.filter((seat) => selectedIds.includes(seat.id));
  const labels = selected.map(seatLabel);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>{`Choose seats for ${movie.title} | Movie Ticket Booking`}</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">
        <Link to={`/movies/${movie.id}`} className="hover:underline">
          {movie.title}
        </Link>
      </h1>
      <p className="mt-3 text-lg">
        {formatShowDay(startsAt)}, {formatShowTime(startsAt)}
        <span className="text-haze"> Ends about {formatShowTime(endsAt)}</span>
      </p>
      <p className="text-haze">
        {cinema.name}, {cinema.city}, {screen.name}, {describeVersion(show.data)}
      </p>
      {wait > 0 && wait <= CANCEL_UNTIL_MS && <p className="mt-3 font-semibold text-marquee">This show begins in {formatRuntime(Math.ceil(wait / 60_000))}. Once paid, a booking for it cannot be cancelled.</p>}
      {cinema.notice && <p className="mt-3 max-w-prose font-semibold break-words text-marquee">{cinema.notice}</p>}
      {show.data.note && <p className="mt-3 font-semibold break-words">{show.data.note}</p>}
      {movie.certificate === 'A' && <p className="mt-3 font-semibold text-marquee">Adults only. Everyone must be 18 or older and may be asked for proof of age.</p>}
      {movie.certificate?.startsWith('UA') && (
        <p className="text-haze">
          {movie.certificate}, {certificates[movie.certificate]}
        </p>
      )}
      {!isSoldOut && <OtherTimes show={show.data} />}
      <section aria-label="Seat map" className="mt-10">
        <h2 className="mb-6 text-center text-4xl">Choose your seats</h2>
        {isSoldOut && <SoldOut show={show.data} />}
        <BestSeats
          seats={seats.data.items}
          prices={prices}
          max={MAX_SEATS}
          onFound={(found) => setSelectedIds(found.map((seat) => seat.id))}
          onMissing={(count) => notify(count === 1 ? 'No seat of this type is free.' : `There are no ${count} free seats together of this type. Try fewer seats, another type, or choose them on the map.`, 'error')}
        />
        <SeatMap seats={seats.data.items} prices={prices} selectedIds={selectedIds} onToggle={toggle} />
        <div className="mt-6">
          <SeatLegend seats={seats.data.items} prices={prices} />
        </div>
      </section>
      <PriceSummary
        seats={selected}
        prices={prices}
        onClear={() => setSelectedIds([])}
        share={
          <ShareButton
            label="Share seats"
            title={movie.title}
            text={`Shall we see ${movie.title} on ${formatShowDay(startsAt)}, ${formatShowTime(startsAt)}, at ${cinema.name}? I would take ${labels.length === 1 ? 'seat' : 'seats'} ${labels.join(', ')}. They are not booked yet:`}
            url={`${window.location.origin}${pathname}?seats=${labels.join(',')}`}
          />
        }
      >
        <p role="status" className="text-marquee not-empty:mb-4">
          {selected.some((seat) => seat.wheelchair) && 'A wheelchair space has no fixed seat. Choose it only if someone in your group uses a wheelchair.'}
        </p>
        <Button className="w-full" loading={saving || status === 'loading'} onClick={() => book(selected)}>
          {status === 'signed-out' ? 'Sign in to book' : 'Review booking'}
        </Button>
      </PriceSummary>
    </div>
  );
}
