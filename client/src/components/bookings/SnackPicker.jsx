import { useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatPrice } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import Select from '../ui/Select.jsx';
import Diet from './Diet.jsx';

const KEY = 'only-vegetarian';

// Remembered on this device. Browsers that block storage throw here.
function readOnlyVegetarian() {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

function rememberOnlyVegetarian(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Not remembered.
  }
}

const quantities = Array.from({ length: 11 }, (_, number) => [number, number === 0 ? 'None' : String(number)]);
const amountsOf = (snacks) => Object.fromEntries(snacks.map((snack) => [snack.snackId, snack.quantity]));

// For customers who had snacks with an earlier booking. They replace what is chosen now.
function LastSnacks({ onChoose }) {
  const { data } = useApi('/bookings/last-snacks');
  if (!data?.items.length) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button variant="secondary" aria-describedby="last-snacks" onClick={() => onChoose(amountsOf(data.items))}>
        Same snacks as last time
      </Button>
      <span id="last-snacks" className="min-w-0 wrap-anywhere text-haze">
        {data.items.map((snack) => `${snack.quantity} × ${snack.name}`).join(', ')}
      </span>
    </div>
  );
}

// Every choice is saved at once, so that nothing is forgotten when paying. `onChanged` gets the booking with its new price.
export default function SnackPicker({ booking, onChanged }) {
  // An extra: without a menu the booking simply goes on.
  const { data } = useApi('/snacks');
  const { error, submit } = useSubmit();
  const [amounts, setAmounts] = useState(() => amountsOf(booking.snacks));
  const [onlyVegetarian, setOnlyVegetarian] = useState(readOnlyVegetarian);
  const latest = useRef(0);
  const section = useRef(null);
  if (!data?.items.length) return null;

  const hasBoth = data.items.some((snack) => snack.vegetarian) && data.items.some((snack) => !snack.vegetarian);
  // Without a choice between both, the remembered one would only empty the menu. What is already chosen stays, because it is part of the price.
  const listed = data.items.filter((snack) => !hasBoth || !onlyVegetarian || snack.vegetarian || amounts[snack.id]);

  function chooseVegetarian(value) {
    setOnlyVegetarian(value);
    rememberOnlyVegetarian(value);
  }

  async function choose(next) {
    setAmounts(next);
    latest.current += 1;
    const request = latest.current;
    const items = data.items.filter((snack) => next[snack.id]).map((snack) => ({ snackId: snack.id, quantity: next[snack.id] }));
    const saved = await submit(() => api.put(`/bookings/${booking.id}/snacks`, { items }));
    // Only the answer to the last choice counts.
    if (request !== latest.current) return;
    if (saved) onChanged(saved);
    else setAmounts(amountsOf(booking.snacks));
  }

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="snacks" className="mt-6 rounded-xl bg-midnight p-5 outline-none sm:p-7">
      <h2 id="snacks" className="text-3xl">
        Add snacks
      </h2>
      <p className="mt-1 text-haze">Pay now and collect them at the snack counter with your ticket. If you have an allergy, ask there first: a snack without allergens listed may still contain some.</p>
      <LastSnacks onChoose={choose} />
      {hasBoth && <Checkbox label="Only vegetarian snacks" checked={onlyVegetarian} onChange={(event) => chooseVegetarian(event.target.checked)} />}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {listed.map((snack) => (
          <Select
            key={snack.id}
            label={
              <span className="flex flex-wrap items-center gap-x-3">
                {snack.name}, {formatPrice(snack.price)} <Diet vegetarian={snack.vegetarian} /> {snack.popular && <span className="text-sm text-marquee">Most popular</span>} {snack.allergens && <span className="min-w-0 text-sm font-normal wrap-anywhere text-haze">Allergens: {snack.allergens}</span>}
              </span>
            }
            value={amounts[snack.id] ?? 0}
            onChange={(event) => choose({ ...amounts, [snack.id]: Number(event.target.value) })}
            options={quantities}
          />
        ))}
      </div>
      {booking.snacks.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p>Your snacks cost {formatPrice(booking.snacks.reduce((sum, snack) => sum + snack.quantity * snack.price, 0))}</p>
          <Button
            variant="quiet"
            onClick={() => {
              choose({});
              // The button goes away with the snacks, so the focus needs another place.
              section.current.focus();
            }}
          >
            Remove all snacks
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-blush">
          {error.message}
        </p>
      )}
    </section>
  );
}
