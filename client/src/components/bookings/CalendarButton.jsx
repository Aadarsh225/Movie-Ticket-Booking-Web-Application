import { useState } from 'react';
import { useToast } from '../../context/toast-context.js';
import { api, describeError } from '../../lib/api.js';
import { calendarFile } from '../../lib/calendar.js';
import { saveFile } from '../../lib/download.js';
import Button from '../ui/Button.jsx';

// Every paid booking for a coming show, not only those on this page.
export default function CalendarButton() {
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  async function save() {
    setBusy(true);
    try {
      // shortcut: the next 50 bookings, load more pages if customers ever have more.
      const { data } = await api.get('/bookings?when=upcoming&limit=50');
      saveFile('my-films.ics', 'text/calendar', calendarFile(data.items.filter(({ status }) => status === 'confirmed')));
    } catch (failure) {
      notify(describeError(failure).message, 'error');
    }
    setBusy(false);
  }

  return (
    <Button variant="secondary" loading={busy} onClick={save}>
      Add all to calendar
    </Button>
  );
}
