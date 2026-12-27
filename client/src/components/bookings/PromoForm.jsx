import { api, fieldError } from '../../lib/api.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';

export default function PromoForm({ booking, onApplied }) {
  const { busy, error, submit } = useSubmit();

  async function apply(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    const saved = await submit(() => api.post(`/bookings/${booking.id}/promo`, { code }));
    if (saved) onApplied(saved);
  }

  return (
    <form onSubmit={apply} className="mt-6 flex max-w-sm items-start gap-3">
      <Input label="Promo code" name="code" required maxLength={20} autoComplete="off" autoCapitalize="characters" className="flex-1" error={fieldError(error, 'code') ?? error?.message} />
      <Button type="submit" variant="secondary" loading={busy} className="mt-[1.95rem]">
        Apply
      </Button>
    </form>
  );
}
