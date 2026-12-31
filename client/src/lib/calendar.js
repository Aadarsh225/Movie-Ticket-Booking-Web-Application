import { seatName } from '../components/seats/categories.js';

const stamp = (instant) => new Date(instant).toISOString().replace(/[-:]|\.\d+/g, '');
const escape = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

// The format allows 75 bytes per line; longer lines continue after a space.
function fold(line) {
  const encoder = new TextEncoder();
  let result = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 74) {
      result += '\r\n ';
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

function entry(booking) {
  const seats = booking.seats.map(seatName).join(', ');
  return [
    'BEGIN:VEVENT',
    // The same id again updates the entry instead of adding a second one.
    `UID:${booking.id}@movie-ticket-booking`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(booking.startsAt)}`,
    `DTEND:${stamp(booking.endsAt)}`,
    `SUMMARY:${escape(booking.movieTitle)}`,
    `LOCATION:${escape(`${booking.cinemaName}, ${booking.cinemaAddress}`)}`,
    `DESCRIPTION:${escape(`${booking.screenName}\nSeats: ${seats}\nBooking reference: ${booking.reference}\n${window.location.origin}/bookings/${booking.id}`)}`,
    'END:VEVENT',
  ];
}

// Booked shows as an iCalendar file, which every common calendar can open.
export const calendarFile = (bookings) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Movie Ticket Booking//EN', ...bookings.flatMap(entry), 'END:VCALENDAR', ''].map(fold).join('\r\n');
