// Cinemas operate in India, which has one time zone and no daylight saving.
const OFFSET = '+05:30';
const DAY_MS = 24 * 60 * 60 * 1000;

export function indianDate(instant = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(instant);
}

export function indianDayRange(date) {
  const start = new Date(`${date}T00:00:00${OFFSET}`);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}
export const indianYearRange = (year) => ({ start: indianDayRange(`${year}-01-01`).start, end: indianDayRange(`${year + 1}-01-01`).start });
