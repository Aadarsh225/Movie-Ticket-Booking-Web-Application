import { HttpError } from '../../errors.js';
import { seatName } from '../seats.js';

// More rows than this would be slow for everyone else on the site.
export const MAX_ROWS = 10_000;

const time = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const rupees = (paise) => (paise / 100).toFixed(2);

const bookingColumns = [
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

const activityColumns = [
  ['Time', (entry) => time.format(entry.createdAt)],
  ['Administrator', (entry) => entry.user.name],
  ['Email', (entry) => entry.user.email],
  ['Change', (entry) => entry.action],
  ['About', (entry) => entry.subject ?? ''],
];

const userColumns = [
  ['Name', (user) => user.name],
  ['Email', (user) => user.email],
  ['Role', (user) => (user.role === 'admin' ? 'Administrator' : user.blockedAt ? 'Blocked customer' : 'Customer')],
  ['Paid (INR)', (user) => rupees(user.spent)],
  ['Joined', (user) => time.format(user.createdAt)],
];

const languages = new Intl.DisplayNames('en', { type: 'language' });

const showColumns = [
  ['Starts', (show) => time.format(show.startsAt)],
  ['Ends', (show) => time.format(show.endsAt)],
  ['Movie', (show) => show.movie.title],
  ['Cinema', (show) => show.cinema.name],
  ['City', (show) => show.cinema.city],
  ['Screen', (show) => show.screen.name],
  ['Format', (show) => show.format],
  ['Language', (show) => languages.of(show.language)],
  ['Subtitles', (show) => (show.subtitles ? languages.of(show.subtitles) : '')],
  ['Note', (show) => show.note ?? ''],
  ['Standard (INR)', (show) => rupees(show.prices.standard)],
  ['Premium (INR)', (show) => rupees(show.prices.premium)],
  ['Recliner (INR)', (show) => rupees(show.prices.recliner)],
  ['Seats', (show) => String(show.seatCount)],
  ['Sold', (show) => String(show.soldSeats)],
  ['Cancelled at', (show) => (show.cancelledAt ? time.format(show.cancelledAt) : '')],
];

const movieColumns = [
  ['Title', (movie) => movie.title],
  ['Release date', (movie) => movie.releaseDate],
  ['Language', (movie) => languages.of(movie.language)],
  ['Genres', (movie) => movie.genres.join(', ')],
  ['Minutes', (movie) => String(movie.runtime)],
  ['Age rating', (movie) => movie.certificate ?? ''],
  ['State', (movie) => (!movie.isActive ? 'Hidden' : movie.isFeatured ? 'Featured' : 'Visible')],
  ['Coming showtimes', (movie) => String(movie.upcomingShows)],
  ['On watchlists', (movie) => String(movie.savedBy)],
  ['Customer reviews', (movie) => String(movie.reviewCount)],
  ['Customer rating of 5', (movie) => (movie.reviewCount ? movie.stars.toFixed(1) : '')],
  ['Rating of 10', (movie) => (movie.rating === null ? '' : movie.rating.toFixed(1))],
];

const reviewColumns = [
  ['Written at', (review) => time.format(review.createdAt)],
  ['Movie', (review) => review.movie.title],
  ['Customer', (review) => review.user.name],
  ['Stars', (review) => String(review.rating)],
  ['Review', (review) => review.text],
  ['Reply', (review) => review.reply ?? ''],
  ['Reports', (review) => String(review.reasons.length)],
];

const messageColumns = [
  ['Written at', (message) => time.format(message.createdAt)],
  ['About', (message) => message.topic],
  ['Customer', (message) => message.user.name],
  ['Email', (message) => message.user.email],
  ['Message', (message) => message.text],
  ['Answer', (message) => message.answer ?? ''],
  ['Answered at', (message) => (message.answeredAt ? time.format(message.answeredAt) : '')],
];

function cell(value) {
  // Spreadsheet programs run text that starts like a formula, and customers choose their own names.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// `what` names the items and says how to get fewer of them.
function toCsv(columns, items, what) {
  if (items.length > MAX_ROWS) throw new HttpError(422, 'TOO_MANY_ROWS', `This list has more than ${MAX_ROWS.toLocaleString('en-IN')} ${what}`);
  return [columns.map(([name]) => name), ...items.map((item) => columns.map(([, read]) => read(item)))].map((row) => `${row.map(cell).join(',')}\r\n`).join('');
}

export const bookingsCsv = (bookings) => toCsv(bookingColumns, bookings, 'bookings. Choose a status or search first.');
export const activityCsv = (entries) => toCsv(activityColumns, entries, 'changes. Choose a day or search first.');
export const usersCsv = (people) => toCsv(userColumns, people, 'users. Search or choose a group first.');
export const showsCsv = (items) => toCsv(showColumns, items, 'showtimes. Choose a date or a cinema first.');
export const moviesCsv = (items) => toCsv(movieColumns, items, 'films. Search or choose a state first.');
export const reviewsCsv = (items) => toCsv(reviewColumns, items, 'reviews. Choose a number of stars or search first.');
export const messagesCsv = (items) => toCsv(messageColumns, items, 'messages. Choose a topic or search first.');
