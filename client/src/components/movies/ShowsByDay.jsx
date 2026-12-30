import { useState } from 'react';
import { daysAway, formatShowDay } from '../../lib/format.js';
import { groupBy } from '../../lib/groupBy.js';

// The days people look for most.
const near = ['today', 'tomorrow'];

// Buttons for the days that have shows. `children` renders the shows of the chosen day.
export default function ShowsByDay({ shows, children }) {
  const days = groupBy(shows, (show) => formatShowDay(show.startsAt));
  const [chosenDay, setChosenDay] = useState(null);
  const day = days.has(chosenDay) ? chosenDay : [...days.keys()][0];

  return (
    <>
      <div role="group" aria-label="Choose a date" className="flex gap-2 overflow-x-auto p-1">
        {[...days].map(([label, [{ startsAt }]]) => (
          <button
            key={label}
            type="button"
            aria-pressed={label === day}
            onClick={() => setChosenDay(label)}
            className={`min-h-11 shrink-0 rounded-md px-4 font-semibold ${label === day ? 'bg-marquee text-ink' : 'bg-midnight hover:bg-velvet'}`}
          >
            {label}
            {near.includes(daysAway(startsAt)) && ` (${daysAway(startsAt)})`}
          </button>
        ))}
      </div>
      {children(days.get(day))}
    </>
  );
}
