import { daysAway, formatPrice, formatReleaseDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

// The codes that everyone may use. Nothing appears when there are none; `action` adds something to each.
export default function Offers({ title, without, action, className = '' }) {
  const { data } = useApi('/offers');
  const offers = data?.items.filter(({ code }) => code !== without) ?? [];
  if (offers.length === 0) return null;
  return (
    <section aria-label={title} className={className}>
      <h2 className="text-3xl">{title}</h2>
      <ul className="mt-4 flex flex-wrap gap-3">
        {offers.map(({ code, percentOff, lastDay, minSpend, firstBooking }) => (
          <li key={code} className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-dashed border-marquee bg-midnight px-4 py-3">
            <p>
              <strong>{percentOff}% off</strong> with code <strong className="tracking-wider text-marquee">{code}</strong>
              {minSpend && <span className="block text-sm">On bookings of {formatPrice(minSpend)} or more</span>}
              {firstBooking && <span className="block text-sm">On your first booking</span>}
              <span className="block text-sm text-haze">{lastDay ? `Until ${formatReleaseDate(lastDay)} (${daysAway(`${lastDay}T00:00:00+05:30`)})` : 'No end date'}</span>
            </p>
            {action?.(code)}
          </li>
        ))}
      </ul>
    </section>
  );
}
