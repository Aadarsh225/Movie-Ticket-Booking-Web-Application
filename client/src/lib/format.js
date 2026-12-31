const languages = new Intl.DisplayNames('en-IN', { type: 'language' });
const releaseDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function formatLanguage(code) {
  try {
    return languages.of(code);
  } catch {
    return code;
  }
}

export function formatRuntime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

// Release dates are plain calendar days, so they must not shift with the visitor's time zone.
export const formatReleaseDate = (date) => releaseDate.format(new Date(`${date}T00:00:00Z`));

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', trailingZeroDisplay: 'stripIfInteger' });
const showDay = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const showTime = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export const formatPrice = (paise) => rupees.format(paise / 100);
// Showtimes are always in cinema time, wherever the visitor is.
export const formatShowDay = (instant) => showDay.format(new Date(instant));
export const formatShowTime = (instant) => showTime.format(new Date(instant));

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
// The calendar day in India, as YYYY-MM-DD.
export const indianDate = (instant) => isoDay.format(new Date(instant));

const daysFromNow = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
// "today", "tomorrow" or "in 5 days", by the calendar in India: a show after midnight is tomorrow, however soon it starts.
export const daysAway = (instant) => daysFromNow.format((Date.parse(indianDate(instant)) - Date.parse(indianDate(new Date()))) / 86_400_000, 'day');

const NEW_DAYS = 14;
// A film is new for two weeks after its release, by the calendar in India.
export function isNewRelease(date) {
  const now = new Date();
  return date <= indianDate(now) && date > indianDate(now.getTime() - NEW_DAYS * 86_400_000);
}

// "less than an hour", "5 hours" or "3 days", rounded down.
export function formatDuration(milliseconds) {
  const hours = Math.floor(milliseconds / 3_600_000);
  if (hours < 1) return 'less than an hour';
  const [number, unit] = hours < 24 ? [hours, 'hour'] : [Math.floor(hours / 24), 'day'];
  return `${number} ${unit}${number === 1 ? '' : 's'}`;
}

export const timeSince = (instant) => formatDuration(new Date() - new Date(instant));

const localTime = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
// Such as 2027-01-10 18:30, which spreadsheets understand.
export const formatLocalTime = (instant) => localTime.format(new Date(instant));
// Between an instant and the value of a date and time field, which is always cinema time.
export const toTimeField = (instant) => formatLocalTime(instant).replace(' ', 'T');

// Night ends at 5 in the morning. In cinema time, like every showtime.
export function timeOfDay(instant) {
  const hour = Number(toTimeField(instant).slice(11, 13));
  if (hour < 5 || hour >= 21) return 'night';
  if (hour < 12) return 'morning';
  return hour < 17 ? 'afternoon' : 'evening';
}

export const fromTimeField = (value) => new Date(`${value}+05:30`).toISOString();
