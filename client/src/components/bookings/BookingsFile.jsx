import { api } from '../../lib/api.js';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatLocalTime } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import { statuses } from './status.js';

const header = ['Film', 'Showtime', 'Cinema', 'Screen', 'Seats', 'Snacks', 'Total (INR)', 'Status', 'Reference'];

const row = (booking) => [
  booking.movieTitle,
  formatLocalTime(booking.startsAt),
  booking.cinemaName,
  booking.screenName,
  booking.seats.map(({ label }) => label).join(', '),
  booking.snacks.map(({ name, quantity }) => `${quantity} x ${name}`).join(', '),
  booking.totalInRupees.toFixed(2),
  statuses[booking.status].label,
  booking.reference,
];

// Every booking of the customer, whatever list is open. The server already gathers them for the download of all data.
export default function BookingsFile() {
  const { busy, error, submit } = useSubmit();

  async function download() {
    const data = await submit(() => api.get('/me/data'));
    if (!data) return;
    const latestFirst = data.bookings.toSorted((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
    saveFile('my-bookings.csv', 'text/csv', toCsv([header, ...latestFirst.map(row)]));
  }

  return (
    <div className="mt-6">
      <Button variant="secondary" loading={busy} onClick={download}>
        Download all bookings as spreadsheet
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-blush">
          {error.message}
        </p>
      )}
    </div>
  );
}
