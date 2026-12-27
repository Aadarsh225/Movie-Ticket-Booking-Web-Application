import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { seatLabel } from '../components/seats/categories.js';
import PriceSummary from '../components/seats/PriceSummary.jsx';
import SeatMap, { SeatLegend } from '../components/seats/SeatMap.jsx';
import Button from '../components/ui/Button.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { formatShowDay, formatShowTime } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';

const MAX_SEATS = 10;
const REFRESH_MS = 5000;

export default function SeatSelection() {
  const { id } = useParams();
  // The key starts a fresh selection when the address changes to another show.
  return <SeatSelectionForShow key={id} path={`/shows/${encodeURIComponent(id)}`} />;
}

function SeatSelectionForShow({ path }) {
  const show = useApi(path);
  const seats = useApi(`${path}/seats`, { refreshMs: REFRESH_MS, onData: dropTakenSeats });
  const notify = useToast();
  const [selectedIds, setSelectedIds] = useState([]);

  function dropTakenSeats({ items }) {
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

  const error = show.error ?? seats.error;
  if (error?.status === 404 || error?.status === 400) {
    return (
      <EmptyState title="Showtime not available" message="It may have started or been withdrawn. Choose another one.">
        <Button to="/movies?section=now-showing">See what is showing</Button>
      </EmptyState>
    );
  }
  if (error) {
    return (
      <ErrorState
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

  const { movie, cinema, screen, startsAt, prices } = show.data;
  const selected = seats.data.items.filter((seat) => selectedIds.includes(seat.id));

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
      </p>
      <p className="text-haze">
        {cinema.name}, {cinema.city}, {screen.name}
      </p>
      <section aria-label="Seat map" className="mt-10">
        <h2 className="mb-6 text-center text-4xl">Choose your seats</h2>
        <SeatMap seats={seats.data.items} prices={prices} selectedIds={selectedIds} onToggle={toggle} />
        <div className="mt-6">
          <SeatLegend seats={seats.data.items} prices={prices} />
        </div>
      </section>
      <PriceSummary seats={selected} prices={prices} />
    </div>
  );
}
