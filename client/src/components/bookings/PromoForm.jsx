import { api, fieldError } from '../../lib/api.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Offers from './Offers.jsx';

export default function PromoForm({ booking, onApplied, onRemoved }) {
  const { busy, error, submit } = useSubmit();

  async function apply(code) {
    const saved = await submit(() => api.post(`/bookings/${booking.id}/promo`, { code }));
    if (saved) onApplied(saved);
  }

  async function remove() {
    const saved = await submit(() => api.delete(`/bookings/${booking.id}/promo`));
    if (saved) onRemoved(saved);
  }

  function send(event) {
    event.preventDefault();
    apply(new FormData(event.currentTarget).get('code'));
  }

  return (
    <>
      <Offers
        title="Offers"
        without={booking.promoCode}
        className="mt-8"
        action={(code) => (
          <Button variant="secondary" disabled={busy} aria-label={`Use code ${code}`} onClick={() => apply(code)}>
            Use
          </Button>
        )}
      />
      <form onSubmit={send} className="mt-6 flex max-w-sm items-start gap-3">
        <Input label="Promo code" name="code" required maxLength={20} autoComplete="off" autoCapitalize="characters" className="flex-1" error={fieldError(error, 'code') ?? error?.message} />
        <Button type="submit" variant="secondary" loading={busy} className="mt-[1.95rem]">
          Apply
        </Button>
      </form>
      {booking.promoCode && (
        <Button variant="secondary" disabled={busy} className="mt-4" onClick={remove}>
          Remove code {booking.promoCode}
        </Button>
      )}
    </>
  );
}
