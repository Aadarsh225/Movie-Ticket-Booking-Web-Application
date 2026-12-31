import { api } from '../../lib/api.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

// Something staff do at the counter. A refusal is explained in the row.
export default function StaffButton({ booking, path, label, variant, onDone }) {
  const { busy, error, submit } = useSubmit();

  async function send() {
    const saved = await submit(() => api.post(`/admin/bookings/${booking.id}/${path}`));
    if (saved) onDone(saved);
  }

  return (
    <>
      <Button variant={variant} loading={busy} className="whitespace-nowrap" aria-label={`${label}: ${booking.reference}`} onClick={send}>
        {label}
      </Button>
      {error && (
        <p role="alert" className="mt-2 max-w-48 text-sm text-blush">
          {error.message}
        </p>
      )}
    </>
  );
}
