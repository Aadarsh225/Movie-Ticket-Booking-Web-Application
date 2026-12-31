import { useRef, useState } from 'react';
import { formatLanguage, formatPrice, formatShowDay, timeOfDay, toTimeField } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import Select from '../ui/Select.jsx';

const times = { morning: 'Morning, before 12', afternoon: 'Afternoon, 12 to 5', evening: 'Evening, 5 to 9', night: 'Night, after 9' };
const timeOrder = Object.keys(times);

const fields = [
  { name: 'time', label: 'Time of day', any: 'Any time', read: (show) => timeOfDay(show.startsAt), format: (value) => times[value], compare: (a, b) => timeOrder.indexOf(a) - timeOrder.indexOf(b) },
  { name: 'language', label: 'Language', any: 'Any language', read: (show) => show.language, format: formatLanguage },
  { name: 'subtitles', label: 'Subtitles', any: 'With or without', read: (show) => show.subtitles ?? 'none', format: (value) => (value === 'none' ? 'No subtitles' : formatLanguage(value)) },
  { name: 'format', label: 'Format', any: 'Any format', read: (show) => show.format, format: (value) => value },
];

// As many as one booking can have.
const MOST_SEATS = 10;
const freeSeats = (show) => show.seatCount - show.takenSeats;
const seatOptions = [['', 'Any number'], ['1', 'Not sold out'], ...Array.from({ length: MOST_SEATS - 1 }, (_, index) => [String(index + 2), `At least ${index + 2}`])];

const cheapest = (show) => Math.min(...Object.values(show.prices));

const hours = [18, 20, 21, 22, 23, 24];
const nameHour = (hour) => (hour === 24 ? 'midnight' : `${hour - 12} pm`);

// The hour in India at which a show is over, counted from the day it belongs to: 25.5 is half past one at night.
function endHour(show) {
  const [hour, minute] = toTimeField(show.startsAt).slice(11).split(':').map(Number);
  // As for the time of day, a show before 5 in the morning belongs to the night before.
  return (hour < 5 ? hour + 24 : hour) + minute / 60 + (new Date(show.endsAt) - new Date(show.startsAt)) / 3_600_000;
}

// By the same day as the buttons for the dates.
const isAtWeekend = (show) => /^(Sat|Sun)/.test(formatShowDay(show.startsAt));

// Narrows the showtimes to a time of day, language, subtitles, format, number of free seats, price, end, the weekend and a free wheelchair space. A field appears only when there is something to choose.
// `children` renders those that are left.
export default function ShowtimeFilters({ shows, children }) {
  const [chosen, setChosen] = useState({});
  const area = useRef(null);
  const choices = fields.map((field) => {
    const values = [...new Set(shows.map(field.read))].sort(field.compare);
    // A choice from another city does not count when it is not possible here.
    return { ...field, values, value: values.includes(chosen[field.name]) ? chosen[field.name] : '' };
  });
  const isScarce = shows.some((show) => freeSeats(show) < MOST_SEATS);
  const needed = isScarce ? Number(chosen.seats ?? 0) : 0;
  // The highest price would leave everything, so it is not a choice.
  const limits = [...new Set(shows.map(cheapest))].sort((a, b) => a - b).slice(0, -1);
  const limit = limits.find((price) => String(price) === chosen.price);
  const ends = shows.map(endHour);
  // Only hours that leave some shows and not all of them.
  const overBy = hours.filter((hour) => ends.some((end) => end <= hour) && ends.some((end) => end > hour));
  const latest = overBy.find((hour) => String(hour) === chosen.end);
  const hasSpace = (show) => show.freeWheelchairSpaces > 0;
  const isSpaceScarce = shows.some(hasSpace) && !shows.every(hasSpace);
  const needsSpace = isSpaceScarce && Boolean(chosen.space);
  const hasOtherDays = shows.some(isAtWeekend) && !shows.every(isAtWeekend);
  const onlyWeekend = hasOtherDays && Boolean(chosen.weekend);
  const matching = shows.filter((show) => (!onlyWeekend || isAtWeekend(show)) && freeSeats(show) >= needed && (!latest || endHour(show) <= latest) && (!needsSpace || hasSpace(show)) && (!limit || cheapest(show) <= limit) && choices.every(({ read, value }) => !value || read(show) === value));

  function clear() {
    setChosen({});
    // The button goes, so the focus needs another place.
    area.current.querySelector('select, input').focus();
  }

  return (
    <>
      <div ref={area} className="flex flex-wrap items-end gap-x-4">
        {choices
          .filter(({ values }) => values.length > 1)
          .map(({ name, label, any, format, values, value }) => (
            <Select key={name} label={label} value={value} onChange={(event) => setChosen({ ...chosen, [name]: event.target.value })} options={[['', any], ...values.map((option) => [option, format(option)])]} className="mb-6 w-full max-w-xs sm:w-56" />
          ))}
        {isScarce && <Select label="Free seats" value={chosen.seats ?? ''} onChange={(event) => setChosen({ ...chosen, seats: event.target.value })} options={seatOptions} className="mb-6 w-full max-w-xs sm:w-56" />}
        {limits.length > 0 && (
          <Select
            label="Cheapest seat"
            value={limit ? chosen.price : ''}
            onChange={(event) => setChosen({ ...chosen, price: event.target.value })}
            options={[['', 'Any price'], ...limits.map((price) => [String(price), `${formatPrice(price)} or less`])]}
            className="mb-6 w-full max-w-xs sm:w-56"
          />
        )}
        {overBy.length > 0 && (
          <Select
            label="Over by"
            value={latest ? chosen.end : ''}
            onChange={(event) => setChosen({ ...chosen, end: event.target.value })}
            options={[['', 'Any hour'], ...overBy.map((hour) => [String(hour), nameHour(hour)])]}
            className="mb-6 w-full max-w-xs sm:w-56"
          />
        )}
        {hasOtherDays && (
          <div className="mb-6">
            <Checkbox label="Only at the weekend" checked={onlyWeekend} onChange={(event) => setChosen({ ...chosen, weekend: event.target.checked })} />
          </div>
        )}
        {isSpaceScarce && (
          <div className="mb-6">
            <Checkbox label="With a free wheelchair space" checked={needsSpace} onChange={(event) => setChosen({ ...chosen, space: event.target.checked })} />
          </div>
        )}
        {(needed > 0 || limit || latest || onlyWeekend || needsSpace || choices.some(({ value }) => value)) && (
          <Button variant="secondary" className="mb-6" onClick={clear}>
            Clear these choices
          </Button>
        )}
      </div>
      <div aria-live="polite">{matching.length === 0 && <p className="rounded-lg bg-midnight px-5 py-8 text-haze">No showtime matches all of these choices. Change one of them.</p>}</div>
      {matching.length > 0 && children(matching)}
    </>
  );
}
