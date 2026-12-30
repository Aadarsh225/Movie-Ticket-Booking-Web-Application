import { formatPrice } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import Select from '../ui/Select.jsx';
import { bestSeats } from './best-seats.js';
import { categories } from './categories.js';

const KEY = 'seats-together';

// How many this customer chose last, remembered on this device. Browsers that block storage throw here.
function readCount(max) {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return Number.isInteger(saved) && saved >= 1 && saved <= max ? saved : 2;
  } catch {
    return 2;
  }
}

function rememberCount(count) {
  try {
    localStorage.setItem(KEY, count);
  } catch {
    // Not remembered.
  }
}

// Finds seats together, so nobody has to search the map for them.
export default function BestSeats({ seats, prices, max, onFound, onMissing }) {
  const used = Object.keys(categories).filter((category) => seats.some((seat) => seat.category === category));

  function find(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const count = Number(form.get('count'));
    rememberCount(count);
    const found = bestSeats(seats, form.get('category'), count);
    if (found) onFound(found);
    else onMissing(count);
  }

  return (
    <form aria-label="Best seats" onSubmit={find} className="mx-auto mb-8 flex max-w-2xl flex-wrap items-end justify-center gap-4">
      <Select label="Seats together" name="count" defaultValue={readCount(max)} options={Array.from({ length: max }, (_, index) => [String(index + 1), String(index + 1)])} />
      <Select label="Seat type" name="category" options={used.map((category) => [category, `${categories[category].label}, ${formatPrice(prices[category])}`])} />
      <Button type="submit" variant="secondary">
        Choose best seats
      </Button>
    </form>
  );
}
