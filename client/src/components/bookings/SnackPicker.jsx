import { useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatPrice } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Checkbox from '../ui/Checkbox.jsx';
import Select from '../ui/Select.jsx';
import Diet from './Diet.jsx';

const quantities = Array.from({ length: 11 }, (_, number) => [number, number === 0 ? 'None' : String(number)]);
const amountsOf = (booking) => Object.fromEntries(booking.snacks.map((snack) => [snack.snackId, snack.quantity]));

// Every choice is saved at once, so that nothing is forgotten when paying. `onChanged` gets the booking with its new price.
export default function SnackPicker({ booking, onChanged }) {
  // An extra: without a menu the booking simply goes on.
  const { data } = useApi('/snacks');
  const { error, submit } = useSubmit();
  const [amounts, setAmounts] = useState(() => amountsOf(booking));
  const [onlyVegetarian, setOnlyVegetarian] = useState(false);
  const latest = useRef(0);
  if (!data?.items.length) return null;

  const hasBoth = data.items.some((snack) => snack.vegetarian) && data.items.some((snack) => !snack.vegetarian);
  // What is already chosen stays, because it is part of the price.
  const listed = data.items.filter((snack) => !onlyVegetarian || snack.vegetarian || amounts[snack.id]);

  async function choose(id, quantity) {
    const next = { ...amounts, [id]: quantity };
    setAmounts(next);
    latest.current += 1;
    const request = latest.current;
    const items = data.items.filter((snack) => next[snack.id]).map((snack) => ({ snackId: snack.id, quantity: next[snack.id] }));
    const saved = await submit(() => api.put(`/bookings/${booking.id}/snacks`, { items }));
    // Only the answer to the last choice counts.
    if (request !== latest.current) return;
    if (saved) onChanged(saved);
    else setAmounts(amountsOf(booking));
  }

  return (
    <section aria-labelledby="snacks" className="mt-6 rounded-xl bg-midnight p-5 sm:p-7">
      <h2 id="snacks" className="text-3xl">
        Add snacks
      </h2>
      <p className="mt-1 text-haze">Pay now and collect them at the snack counter with your ticket. If you have an allergy, ask there first: a snack without allergens listed may still contain some.</p>
      {hasBoth && <Checkbox label="Only vegetarian snacks" checked={onlyVegetarian} onChange={(event) => setOnlyVegetarian(event.target.checked)} />}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {listed.map((snack) => (
          <Select
            key={snack.id}
            label={
              <span className="flex flex-wrap items-center gap-x-3">
                {snack.name}, {formatPrice(snack.price)} <Diet vegetarian={snack.vegetarian} /> {snack.allergens && <span className="min-w-0 text-sm font-normal wrap-anywhere text-haze">Allergens: {snack.allergens}</span>}
              </span>
            }
            value={amounts[snack.id] ?? 0}
            onChange={(event) => choose(snack.id, Number(event.target.value))}
            options={quantities}
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-blush">
          {error.message}
        </p>
      )}
    </section>
  );
}
