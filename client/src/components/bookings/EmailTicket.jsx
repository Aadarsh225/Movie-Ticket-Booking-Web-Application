import { useState } from 'react';
import { useToast } from '../../context/toast-context.js';
import { api, describeError } from '../../lib/api.js';
import Button from '../ui/Button.jsx';

export default function EmailTicket({ booking }) {
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  async function send() {
    setBusy(true);
    try {
      const { data } = await api.post(`/bookings/${booking.id}/email`);
      notify(`Your ticket was sent to ${data.sentTo}.`);
    } catch (failure) {
      notify(describeError(failure).message, 'error');
    }
    setBusy(false);
  }

  return (
    <Button variant="secondary" loading={busy} onClick={send}>
      Email my ticket
    </Button>
  );
}
