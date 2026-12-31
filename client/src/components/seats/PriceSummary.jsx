import { useRef } from 'react';
import { formatPrice } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import { categories, seatLabel } from './categories.js';

export default function PriceSummary({ seats, prices, onClear, share, children }) {
  const section = useRef(null);
  const total = seats.reduce((sum, seat) => sum + prices[seat.category], 0);
  const groups = Object.keys(categories)
    .map((category) => ({ category, chosen: seats.filter((seat) => seat.category === category) }))
    .filter(({ chosen }) => chosen.length > 0);

  return (
    <section ref={section} tabIndex={-1} aria-label="Your seats" className="sticky bottom-0 mx-auto mt-8 max-w-2xl rounded-t-xl border border-b-0 border-seam bg-midnight px-5 py-4 outline-none">
      {seats.length === 0 ? (
        <p className="text-haze">Choose a seat to see the price.</p>
      ) : (
        <>
          <ul className="space-y-1">
            {groups.map(({ category, chosen }) => (
              <li key={category} className="flex justify-between gap-4">
                <span>
                  {categories[category].label}: {chosen.map(seatLabel).join(', ')}
                </span>
                <span className="shrink-0 text-haze">
                  {chosen.length} × {formatPrice(prices[category])}
                </span>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="mt-3 flex items-baseline justify-between border-t border-seam pt-3">
            <span>
              Total for {seats.length} {seats.length === 1 ? 'seat' : 'seats'}
            </span>
            <strong className="font-display text-4xl leading-none">{formatPrice(total)}</strong>
          </p>
          <div className="mt-4">{children}</div>
          <div className="mt-3 flex flex-wrap justify-center gap-3">
            {share}
            <Button
              variant="quiet"
              onClick={() => {
                onClear();
                // This button goes away with the seats, so the focus needs another place.
                section.current.focus();
              }}
            >
              Clear seats
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
