import { formatPrice } from '../money.js';
import { seatName } from '../services/seats.js';

const day = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const languages = new Intl.DisplayNames('en-IN', { type: 'language' });

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (character) => entities[character]);

function facts(booking) {
  const { format, language, subtitles } = booking.show;
  const seats = booking.seats.map(({ label, seat }) => seatName({ label, wheelchair: seat.wheelchair })).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return [
    ['Movie', booking.movieTitle],
    ['Showtime', `${day.format(booking.startsAt)}, ${time.format(booking.startsAt)}`],
    ['Cinema', `${booking.cinemaName}, ${booking.screenName}, ${format}`],
    ['Language', `${languages.of(language)}${subtitles ? `, ${languages.of(subtitles)} subtitles` : ''}`],
    ['Address', booking.cinemaAddress],
    [seats.length === 1 ? 'Seat' : 'Seats', seats.join(', ')],
    ...(booking.snacks.length ? [['Snacks', booking.snacks.map(({ name, quantity }) => `${quantity} × ${name}`).join(', ')]] : []),
    ['Booking reference', booking.reference],
  ];
}

// `settingsUrl` is given for emails that the customer can turn off.
// The same content as plain text and as HTML. Everything that came from a person is escaped here, in one place.
function compose({ subject, name, intro, rows, url, action = 'Open your ticket', closing, settingsUrl }) {
  const text = [`Hello ${name},`, intro, rows.map(([label, value]) => `${label}: ${value}`).join('\n'), `${action}: ${url}`, closing, ...(settingsUrl ? [`${SETTINGS}: ${settingsUrl}`] : [])].join('\n\n');
  const cells = rows
    .map(([label, value]) => `<tr><th scope="row" style="padding:6px 16px 6px 0;text-align:left;vertical-align:top;font-weight:normal;color:#51607f">${escape(label)}</th><td style="padding:6px 0;font-weight:bold;white-space:pre-line">${escape(value)}</td></tr>`)
    .join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#0a1228;font:16px/1.5 Arial,sans-serif"><div style="max-width:560px;margin:0 auto">
<h1 style="font-size:24px;line-height:1.2">${escape(subject)}</h1><p>Hello ${escape(name)},</p><p>${escape(intro)}</p>
<table style="border-collapse:collapse;margin:20px 0">${cells}</table>
<p><a href="${escape(url)}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:#d0213c;color:#ffffff;font-weight:bold;text-decoration:none">${escape(action)}</a></p>
<p style="color:#51607f">${escape(closing)}</p>${settingsUrl ? `<p><a href="${escape(settingsUrl)}" style="color:#51607f">${SETTINGS}</a></p>` : ''}</div></body></html>`;
  return { subject, text, html };
}

const SETTINGS = 'Choose which emails you get';
const REFUND_RULE = 'You can cancel for a full refund up to 2 hours before the show.';

// Everything that is being returned, which can include an extra payment.
export function cancellationEmail(booking, url) {
  const amount = booking.payments.filter((payment) => payment.refundRequestedAt).reduce((sum, payment) => sum + payment.amount, 0);
  return compose({
    subject: `Cancelled: ${booking.movieTitle}`,
    name: booking.user.name,
    intro: `${booking.show.cancelledAt ? 'The cinema cancelled this showtime, so your tickets are no longer valid.' : 'Your booking was cancelled and your tickets are no longer valid.'} Your payment is being returned in full.`,
    rows: [...facts(booking), ['Refund', formatPrice(amount)]],
    url,
    action: 'Open your booking',
    closing: 'You do not need to do anything.',
  });
}

export function openingEmail({ movie, user, shows }, url, settingsUrl) {
  const [{ startsAt }] = shows;
  return compose({
    subject: `Booking is open: ${movie.title}`,
    name: user.name,
    intro: 'A film on your watchlist can now be booked.',
    rows: [
      ['Movie', movie.title],
      ['First showtime', `${day.format(startsAt)}, ${time.format(startsAt)}`],
      ['Showing in', [...new Set(shows.map((show) => show.cinema.city))].sort().join(', ')],
    ],
    url,
    action: 'Choose a showtime',
    settingsUrl,
    closing: 'You get this email once for each film you saved before its booking opened.',
  });
}

export function seatsFreeEmail({ show, user }, url) {
  return compose({
    subject: `Seats are free: ${show.movie.title}`,
    name: user.name,
    intro: 'A showtime that was sold out has free seats again. They go to whoever books first.',
    rows: [
      ['Movie', show.movie.title],
      ['Showtime', `${day.format(show.startsAt)}, ${time.format(show.startsAt)}`],
      ['Cinema', `${show.cinema.name}, ${show.cinema.city}`],
      ['Free seats', show.seatCount - show.takenSeats],
    ],
    url,
    action: 'Choose your seats',
    closing: 'You get this email once. If the seats are gone again, you can ask for another one on the same page.',
  });
}

export function reviewRequestEmail(booking, url, settingsUrl) {
  return compose({
    subject: `How was ${booking.movieTitle}?`,
    name: booking.user.name,
    intro: 'Give the film one to five stars and help others decide. A few words are welcome too.',
    rows: [
      ['Movie', booking.movieTitle],
      ['You saw it on', day.format(booking.startsAt)],
      ['Cinema', booking.cinemaName],
    ],
    url,
    action: 'Rate the film',
    settingsUrl,
    closing: 'You get this email once for each film. Your review shows only your first name.',
  });
}

export function answerEmail({ message, user }, url) {
  return compose({
    subject: 'An answer to your message',
    name: user.name,
    intro: 'Thank you for writing to us. Here is our answer.',
    rows: [
      ['Your message', message.text],
      ['Our answer', message.answer],
    ],
    url,
    action: 'Open your messages',
    closing: 'If you have another question, send us a new message on the same page.',
  });
}

export function reminderEmail(booking, url, settingsUrl) {
  return compose({
    subject: `Reminder: ${booking.movieTitle} starts at ${time.format(booking.startsAt)}`,
    name: booking.user.name,
    intro: 'Your show is coming up. Show the code on your ticket at the entrance.',
    rows: facts(booking),
    url,
    settingsUrl,
    closing: REFUND_RULE,
  });
}

export function confirmationEmail(booking, url) {
  return compose({
    subject: `Your tickets for ${booking.movieTitle}`,
    name: booking.user.name,
    intro: 'Your payment was received and your seats are booked. Show the code on your ticket at the entrance.',
    rows: [...facts(booking), ['Paid', formatPrice(booking.total)]],
    url,
    closing: REFUND_RULE,
  });
}
