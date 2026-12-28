import { useRef, useState } from 'react';
import { categories } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import { addRow, countSeats, MAX_ROWS, MAX_WIDTH, removeRow, setWidth, toggleColumn, toggleSeat, updateRow } from './layout.js';

const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };

export default function LayoutEditor({ layout, onChange }) {
  const { rows, width } = layout;
  const grid = useRef(null);
  // One seat takes part in Tab order; arrow keys move between the rest.
  const [focus, setFocus] = useState([0, 1]);
  const tabRow = Math.min(focus[0], rows.length - 1);
  const tabNumber = Math.min(focus[1], width);
  const columns = Array.from({ length: width }, (_, index) => index + 1);

  function move(event, rowIndex, number) {
    if (!moves[event.key]) return;
    event.preventDefault();
    const [down, across] = moves[event.key];
    grid.current.querySelector(`[data-cell="${rowIndex + down}-${number + across}"]`)?.focus();
  }

  function changeWidth(event) {
    const next = event.target.valueAsNumber;
    if (Number.isInteger(next) && next >= 1 && next <= MAX_WIDTH) onChange(setWidth(layout, next));
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-4">
        {/* Uncontrolled, so the field can be emptied while typing. */}
        <Input label="Seats across" type="number" min={1} max={MAX_WIDTH} defaultValue={width} onChange={changeWidth} className="w-32" />
        <Button variant="secondary" disabled={rows.length >= MAX_ROWS} onClick={() => onChange(addRow(layout))}>
          Add row
        </Button>
        <p className="py-2 text-haze" role="status">
          {countSeats(layout)} seats
        </p>
      </div>
      <p className="mt-4 text-haze">Choose a seat to turn it into an aisle, or a number at the top to do the same for the whole column.</p>
      <div className="mt-4 overflow-x-auto rounded-xl bg-midnight p-4">
        <div className="w-max">
          <div className="projection-screen mb-6 bg-screen py-1.5 text-center text-sm font-semibold text-ink">Screen this way</div>
          <div className="mb-2 ml-9 flex gap-1.5">
            {columns.map((number) => (
              <button key={number} type="button" aria-label={`Column ${number}: switch between aisle and seats`} onClick={() => onChange(toggleColumn(layout, number))} className="size-9 rounded-md text-sm text-haze hover:bg-velvet hover:text-screen">
                {number}
              </button>
            ))}
          </div>
          <div ref={grid} role="group" aria-label="Seats. Use the arrow keys to move and Space to switch between seat and aisle." className="space-y-1.5">
            {rows.map(({ row, category, numbers }, rowIndex) => (
              <div key={row} className="flex items-center gap-3">
                <span aria-hidden="true" className="w-6 text-center text-sm text-haze">
                  {row}
                </span>
                <div className="flex gap-1.5">
                  {columns.map((number) => {
                    const isSeat = numbers.includes(number);
                    return (
                      <button
                        key={number}
                        type="button"
                        data-cell={`${rowIndex}-${number}`}
                        aria-label={`${row}${number}`}
                        aria-pressed={isSeat}
                        tabIndex={rowIndex === tabRow && number === tabNumber ? 0 : -1}
                        onFocus={() => setFocus([rowIndex, number])}
                        onKeyDown={(event) => move(event, rowIndex, number)}
                        onClick={() => onChange(toggleSeat(layout, row, number))}
                        className={`size-9 rounded-t-lg rounded-b-sm border-2 text-xs ${isSeat ? `${categories[category].seat} bg-ink hover:bg-seam` : 'border-dashed border-seam/60 text-transparent hover:border-haze'}`}
                      >
                        {row}
                        {number}
                      </button>
                    );
                  })}
                </div>
                <select aria-label={`Seat type in row ${row}`} value={category} onChange={(event) => onChange(updateRow(layout, row, { category: event.target.value }))} className="min-h-9 rounded-md border border-seam bg-ink px-2">
                  {Object.entries(categories).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <button type="button" aria-label={`Remove row ${row}`} onClick={() => onChange(removeRow(layout, row))} className="min-h-9 rounded-md px-2 text-haze hover:bg-velvet hover:text-screen">
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
