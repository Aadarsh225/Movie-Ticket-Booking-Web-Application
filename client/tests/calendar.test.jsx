import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { calendarFile } from '../src/lib/calendar.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

const confirmed = { ...booking, status: 'confirmed', endsAt: '2099-01-10T15:05:00.000Z' };

test('the file has the exact times, escaped text and lines of at most 75 bytes', () => {
  const movieTitle = `Tom, Jerry; and \\ friends\nEND:VEVENT ${'रात की गाड़ी '.repeat(8)}`;
  const file = calendarFile([{ ...confirmed, movieTitle }]);
  const lines = file.split('\r\n');
  expect(lines).toContain('DTSTART:20990110T130000Z');
  expect(lines).toContain('DTEND:20990110T150500Z');
  expect(Math.max(...lines.map((line) => new TextEncoder().encode(line).length))).toBeLessThanOrEqual(75);
  const whole = file.replaceAll('\r\n ', '').split('\r\n');
  // A title cannot add lines of its own.
  expect(whole.filter((line) => line === 'END:VEVENT')).toHaveLength(1);
  expect(whole).toContain(`SUMMARY:Tom\\, Jerry\\; and \\\\ friends\\nEND:VEVENT ${'रात की गाड़ी '.repeat(8)}`);
  expect(whole.find((line) => line.startsWith('DESCRIPTION:'))).toContain('Booking reference: ABCD2345\\nhttp://localhost:3000/bookings/b1');
});

test('only a confirmed booking for a coming show offers the calendar file', async () => {
  clerk.reset();
  clerk.state.signedIn = true;
  let current = confirmed;
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : current));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Add to calendar' }));
  expect(saveFile).toHaveBeenCalledWith('booking-ABCD2345.ics', 'text/calendar', expect.stringContaining('/bookings/b1'));
  cleanup();
  current = { ...confirmed, startsAt: '2020-01-10T13:00:00.000Z' };
  open('/bookings/b1');
  await screen.findByRole('button', { name: 'Print ticket' });
  expect(screen.queryByRole('button', { name: 'Add to calendar' })).not.toBeInTheDocument();
});

test('all paid coming bookings are added at once, also those on later pages', async () => {
  clerk.reset();
  clerk.state.signedIn = true;
  saveFile.mockClear();
  let all = () => page([confirmed, { ...booking, id: 'b2' }, { ...confirmed, id: 'b3', movieTitle: 'Salt Road' }]);
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : url.searchParams.get('limit') === '50' ? all() : page([confirmed], 2)));
  open('/bookings');
  const button = await screen.findByRole('button', { name: 'Add all to calendar' });
  await userEvent.click(button);
  const [name, type, text] = saveFile.mock.calls[0];
  expect([name, type]).toEqual(['my-films.ics', 'text/calendar']);
  expect(text.match(/^UID:.*$/gm).map((line) => line.trim())).toEqual(['UID:b1@movie-ticket-booking', 'UID:b3@movie-ticket-booking']);
  expect(text.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  all = () => Promise.reject(httpError(500, 'X', 'Broken'));
  await userEvent.click(button);
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  expect(saveFile).toHaveBeenCalledTimes(1);
  cleanup();
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : page([booking])));
  open('/bookings');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByRole('button', { name: 'Add all to calendar' })).not.toBeInTheDocument();
});

test('the day a film comes out is added as a whole day, until it is out', async () => {
  clerk.reset();
  saveFile.mockClear();
  let film = { ...movie, title: 'Salt; Road', releaseDate: '2099-01-09' };
  mockApi((url) => (url.pathname === '/movies/m1' ? film : { items: [], page: 1, pages: 0, total: 0, average: null }));
  open('/movies/m1');
  await userEvent.click(await screen.findByRole('button', { name: 'Add release day to calendar' }));
  const [name, type, text] = saveFile.mock.calls[0];
  expect([name, type]).toEqual(['release-day.ics', 'text/calendar']);
  expect(text.split('\r\n')).toEqual(expect.arrayContaining(['BEGIN:VCALENDAR', 'UID:release-m1@movie-ticket-booking', 'DTSTART;VALUE=DATE:20990109', 'SUMMARY:Salt\\; Road comes out', 'DESCRIPTION:http://localhost:3000/movies/m1', 'END:VCALENDAR']));
  cleanup();
  film = { ...film, releaseDate: '2020-01-09' };
  open('/movies/m1');
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByRole('button', { name: 'Add release day to calendar' })).not.toBeInTheDocument();
});
test('a ticket for a coming show leads to a filled-in entry in Google Calendar, without the reference', async () => {
  clerk.reset();
  clerk.state.signedIn = true;
  let current = { ...confirmed, movieTitle: 'Tom & Jerry' };
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : current));
  open('/bookings/b1');
  const { href } = await screen.findByRole('link', { name: 'Add to Google Calendar (opens in a new tab)' });
  const { origin, searchParams } = new URL(href);
  expect(origin).toBe('https://calendar.google.com');
  expect(Object.fromEntries(searchParams)).toMatchObject({ action: 'TEMPLATE', text: 'Tom & Jerry', dates: '20990110T130000Z/20990110T150500Z', location: `${booking.cinemaName}, ${booking.cinemaAddress}` });
  expect(searchParams.get('details')).toContain('http://localhost:3000/bookings/b1');
  expect(href).not.toContain('ABCD2345');
  cleanup();
  current = { ...confirmed, startsAt: '2020-01-10T13:00:00.000Z' };
  open('/bookings/b1');
  await screen.findByRole('button', { name: 'Print ticket' });
  expect(screen.queryByRole('link', { name: /Google Calendar/ })).not.toBeInTheDocument();
});
