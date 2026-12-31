import { useState } from 'react';
import { useApi } from '../../lib/useApi.js';
import { seatLabel } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';

// Room for the letters of the rows and for the screen, in seats.
const LEFT = 1.6;
const TOP = 1.8;

// Seats are in the column of their number, as on the map they were chosen from. The drawing shrinks to the width there is.
function Hall({ booking }) {
  const { data, error, reload } = useApi(`/shows/${booking.showId}/seats`);
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) {
    return (
      <div role="status">
        <span className="sr-only">Loading the hall</span>
        <Skeleton className="h-48" />
      </div>
    );
  }

  const labels = booking.seats.map((seat) => seat.label);
  const rows = [...new Set(data.items.map((seat) => seat.row))];
  const columns = Math.max(...data.items.map((seat) => seat.number));
  const ownIn = (row) => data.items.filter((seat) => seat.row === row && labels.includes(seatLabel(seat))).map(seatLabel);

  return (
    <>
      <svg viewBox={`0 0 ${LEFT + columns} ${TOP + rows.length}`} role="img" aria-label="Plan of the hall with your seats marked" className="max-h-[50vh] w-full">
        <rect x={LEFT} width={columns} height="0.5" rx="0.25" className="fill-screen" />
        {rows.map((row, index) => (
          <text key={row} x="0" y={TOP + index + 0.75} fontSize="0.75" className="fill-haze">
            {row}
          </text>
        ))}
        {data.items.map((seat) => {
          const isOwn = labels.includes(seatLabel(seat));
          return <rect key={seat.id} x={LEFT + seat.number - 0.9} y={TOP + rows.indexOf(seat.row) + 0.1} width="0.8" height="0.8" rx="0.15" strokeWidth="0.1" className={isOwn ? 'fill-curtain stroke-screen' : 'fill-seam'} />;
        })}
      </svg>
      <p className="mt-4 text-haze">The screen is at the top. Your seats are red.</p>
      <ul className="mt-2 space-y-1">
        {rows.map((row, index) => {
          const own = ownIn(row);
          return (
            own.length > 0 && (
              <li key={row}>
                {own.join(', ')}: row {index + 1} of {rows.length} from the screen
              </li>
            )
          );
        })}
      </ul>
    </>
  );
}

export default function HallPlan({ booking }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        See where you sit
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={booking.screenName}>
        <Hall booking={booking} />
      </Modal>
    </>
  );
}
