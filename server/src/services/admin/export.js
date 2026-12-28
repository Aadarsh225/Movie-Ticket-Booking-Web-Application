import { HttpError } from '../../errors.js';
import { seatName } from '../seats.js';

// More rows than this would be slow for everyone else on the site.
export const MAX_ROWS = 10_000;

const time = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const rupees = (paise) => (paise / 100).toFixed(2);

const columns = [
  ['Reference', (booking) => booking.reference],
  ['Status', (booking) => booking.status],
  ['Booked at', (booking) => time.format(booking.createdAt)],
  ['Customer', (booking) => booking.user.name],
  ['Email', (booking) => booking.user.email],
  ['Movie', (booking) => booking.movieTitle],
  ['Cinema', (booking) => booking.cinemaName],
  ['Screen', (booking) => booking.screenName],
  ['Showtime', (booking) => time.format(booking.startsAt)],
  ['Seats', (booking) => booking.seats.map(seatName).join(', ')],
  ['Snacks', (booking) => booking.snacks.map((snack) => `${snack.quantity} x ${snack.name}`).join(', ')],
  ['Promo code', (booking) => booking.promoCode ?? ''],
  ['Discount (INR)', (booking) => rupees(booking.discount)],
  ['Total (INR)', (booking) => rupees(booking.total)],
  ['Refund', (booking) => booking.refund ?? ''],
  ['Checked in at', (booking) => (booking.checkedInAt ? time.format(booking.checkedInAt) : '')],
  ['Cancel reason', (booking) => booking.cancelReason ?? ''],
];

function cell(value) {
  // Spreadsheet programs run text that starts like a formula, and customers choose their own names.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function bookingsCsv(bookings) {
  if (bookings.length > MAX_ROWS) throw new HttpError(422, 'TOO_MANY_ROWS', `This list has more than ${MAX_ROWS.toLocaleString('en-IN')} bookings. Choose a status or search first.`);
  return [columns.map(([name]) => name), ...bookings.map((booking) => columns.map(([, read]) => read(booking)))].map((row) => `${row.map(cell).join(',')}\r\n`).join('');
}
