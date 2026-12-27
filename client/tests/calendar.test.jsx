import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { calendarFile } from '../src/lib/calendar.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

const confirmed = { ...booking, status: 'confirmed', endsAt: '2099-01-10T15:05:00.000Z' };

test('the file has the exact times, escaped text and lines of at most 75 bytes', () => {
  const movieTitle = `Tom, Jerry; and \\ friends\nEND:VEVENT ${'रात की गाड़ी '.repeat(8)}`;
  const file = calendarFile({ ...confirmed, movieTitle }, 'https://site.example/bookings/b1');
  const lines = file.split('\r\n');
  expect(lines).toContain('DTSTART:20990110T130000Z');
  expect(lines).toContain('DTEND:20990110T150500Z');
  expect(Math.max(...lines.map((line) => new TextEncoder().encode(line).length))).toBeLessThanOrEqual(75);
  const whole = file.replaceAll('\r\n ', '').split('\r\n');
  // A title cannot add lines of its own.
  expect(whole.filter((line) => line === 'END:VEVENT')).toHaveLength(1);
  expect(whole).toContain(`SUMMARY:Tom\\, Jerry\\; and \\\\ friends\\nEND:VEVENT ${'रात की गाड़ी '.repeat(8)}`);
  expect(whole.find((line) => line.startsWith('DESCRIPTION:'))).toContain('Booking reference: ABCD2345\\nhttps://site.example/bookings/b1');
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
