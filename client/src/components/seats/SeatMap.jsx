import { useRef, useState } from 'react';
import { formatPrice } from '../../lib/format.js';
import { categories, seatLabel } from './categories.js';

const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };

function groupRows(seats) {
  const rows = new Map();
  for (const seat of seats) rows.set(seat.row, [...(rows.get(seat.row) ?? []), seat]);
  return [...rows.values()];
}

// The next seat in a row, or the seat nearest in number in the next row.
function neighbour(rows, seat, [down, across]) {
  const rowIndex = rows.findIndex((row) => row[0].row === seat.row);
  if (across) return rows[rowIndex][rows[rowIndex].indexOf(seat) + across];
  return rows[rowIndex + down]?.toSorted((a, b) => Math.abs(a.number - seat.number) - Math.abs(b.number - seat.number))[0];
}

// The seat keeps its number in the spoken name and in the list of chosen seats.
function WheelchairIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
      <circle cx="10" cy="3.5" r="1.5" fill="currentColor" />
      <path d="M10 8v6h5.5l2.5 5.5M10 10.5h4.5M7 11.5a5.3 5.3 0 1 0 7.5 6.5" />
    </svg>
  );
}

function Seat({ seat, price, selected, ...props }) {
  const { label, seat: border } = categories[seat.category];
  const look = !seat.available
    ? 'cursor-not-allowed border-transparent bg-seam/50 text-haze'
    : selected
      ? 'border-screen bg-curtain font-bold text-screen'
      : `${border} bg-midnight hover:bg-seam`;

  return (
    <button
      type="button"
      data-seat={seat.id}
      style={{ gridColumn: seat.number }}
      aria-label={[seatLabel(seat), label, seat.wheelchair && 'wheelchair space', seat.available ? price && formatPrice(price) : 'taken'].filter(Boolean).join(', ')}
      aria-pressed={selected}
      aria-disabled={!seat.available}
      className={`flex size-9 items-center justify-center rounded-t-lg rounded-b-sm border-2 text-xs ${look}`}
      {...props}
    >
      {!seat.available ? '×' : seat.wheelchair ? <WheelchairIcon /> : seatLabel(seat)}
    </button>
  );
}

// Seats sit in the column of their number, so missing numbers appear as aisles. Staff see it without prices.
export default function SeatMap({ seats, prices = {}, selectedIds, onToggle }) {
  const rows = groupRows(seats);
  const map = useRef(null);
  const [focusId, setFocusId] = useState(null);
  // One seat takes part in Tab order; arrow keys move between the rest.
  const tabSeat = seats.find((seat) => seat.id === focusId) ?? seats[0];

  function move(event, seat) {
    if (!moves[event.key]) return;
    event.preventDefault();
    const next = neighbour(rows, seat, moves[event.key]);
    if (next) map.current.querySelector(`[data-seat="${CSS.escape(next.id)}"]`).focus();
  }

  return (
    <div className="overflow-x-auto pb-3">
      <div className="mx-auto w-max px-1">
        <div className="projection-screen mb-10 bg-screen py-2 text-center text-sm font-semibold text-ink">Screen this way</div>
        <div ref={map} role="group" aria-label="Seats. Use the arrow keys to move and Space to choose." className="space-y-2">
          {rows.map((row) => (
            <div key={row[0].row} className="flex items-center gap-3">
              <span aria-hidden="true" className="w-6 text-center text-sm text-haze">
                {row[0].row}
              </span>
              <div className="grid auto-cols-[2.25rem] grid-flow-col gap-1.5">
                {row.map((seat) => (
                  <Seat
                    key={seat.id}
                    seat={seat}
                    price={prices[seat.category]}
                    selected={selectedIds.includes(seat.id)}
                    tabIndex={seat === tabSeat ? 0 : -1}
                    onFocus={() => setFocusId(seat.id)}
                    onKeyDown={(event) => move(event, seat)}
                    onClick={() => seat.available && onToggle(seat)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SeatLegend({ seats, prices }) {
  const used = Object.keys(categories).filter((category) => seats.some((seat) => seat.category === category));
  return (
    <ul aria-label="Seat types" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
      {used.map((category) => (
        <li key={category} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-5 rounded-t-md rounded-b-sm border-2 bg-midnight ${categories[category].seat}`} />
          {categories[category].label} {formatPrice(prices[category])}, {seats.filter((seat) => seat.category === category && seat.available).length} free
        </li>
      ))}
      {seats.some((seat) => seat.wheelchair) && (
        <li className="flex items-center gap-2">
          <span aria-hidden="true">
            <WheelchairIcon />
          </span>
          Wheelchair space
        </li>
      )}
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="size-5 rounded-t-md rounded-b-sm border-2 border-screen bg-curtain" />
        Your choice
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-t-md rounded-b-sm bg-seam/50 text-haze">
          ×
        </span>
        Taken
      </li>
    </ul>
  );
}
