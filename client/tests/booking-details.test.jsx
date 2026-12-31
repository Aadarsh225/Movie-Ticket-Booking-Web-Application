import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { ticketPicture } from '../src/lib/ticket-picture.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open, seat } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
// The test browser has no canvas.
vi.mock('../src/lib/ticket-picture.js', () => ({ ticketPicture: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const mockBooking = (answer) => mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/snacks': { items: [] } })[url.pathname] ?? answer());

test('the review shows the seats in order, the total and the time left', async () => {
  mockBooking(() => booking);
  open('/bookings/b1');
  expect(await screen.findByRole('heading', { name: 'Review your booking' })).toBeInTheDocument();
  expect(screen.getByRole('timer')).toHaveTextContent('10:00');
  expect(within(screen.getByRole('list', { name: 'Seats' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Seat A2, Standard₹200', 'Seat A10, Premium₹300.50']);
  expect(screen.getByText('₹500.50')).toBeInTheDocument();
  expect(screen.getByText('ABCD2345')).toBeInTheDocument();
});

test('when time runs out the page asks the server and shows the result', async () => {
  vi.useFakeTimers();
  let answer = { ...booking, secondsLeft: 61 };
  mockBooking(() => answer);
  open('/bookings/b1');
  await act(() => vi.advanceTimersByTimeAsync(0));
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.getByRole('timer')).toHaveTextContent('0:59');
  answer = { ...booking, status: 'expired', secondsLeft: 0 };
  await act(() => vi.advanceTimersByTimeAsync(60000));
  expect(screen.getByRole('heading', { name: 'This booking has expired' })).toBeInTheDocument();
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Choose seats again' })).toHaveAttribute('href', '/shows/s1');
});

test('cancelling asks first, then releases the booking', async () => {
  let answer = booking;
  mockBooking(() => answer);
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    answer = { ...booking, status: 'cancelled', secondsLeft: 0 };
    return { data: answer };
  });
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
  const dialog = screen.getByRole('dialog', { name: 'Cancel this booking?' });
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel booking' }));
  expect(post).toHaveBeenCalledWith('/bookings/b1/cancel');
  expect(await screen.findByRole('heading', { name: 'This booking was cancelled' })).toBeInTheDocument();
});

test('cancelling a paid booking says how much is refunded', async () => {
  mockBooking(() => ({ ...booking, status: 'confirmed', secondsLeft: 0 }));
  vi.spyOn(api, 'post').mockResolvedValue({ data: { ...booking, status: 'cancelled', refund: 'done' } });
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel this booking?' }));
  expect(dialog.getByText(/₹500.50 will be refunded/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel booking' }));
  expect(await screen.findByText('Booking cancelled. Your payment is refunded.')).toBeInTheDocument();
});

test('shortly before the show a confirmed booking has no countdown or cancel button', async () => {
  mockBooking(() => ({ ...booking, status: 'confirmed', secondsLeft: 0, canCancel: false }));
  open('/bookings/b1');
  expect(await screen.findByRole('heading', { name: 'Your booking is confirmed' })).toBeInTheDocument();
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument();
});

test('an unknown booking is explained', async () => {
  mockBooking(() => Promise.reject(httpError(404)));
  open('/bookings/b9');
  expect(await screen.findByRole('heading', { name: 'Booking not found' })).toBeInTheDocument();
});

test('only a confirmed booking has a ticket code and can be printed', async () => {
  let answer = { ...booking, status: 'confirmed' };
  mockBooking(() => answer);
  window.print = vi.fn();
  open('/bookings/b1');
  expect(await screen.findByTitle('Ticket code for booking ABCD2345')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Print ticket' }));
  expect(window.print).toHaveBeenCalledOnce();
  cleanup();
  answer = { ...answer, status: 'cancelled' };
  open('/bookings/b1');
  await screen.findByRole('heading', { name: 'This booking was cancelled' });
  expect(screen.queryByTitle(/Ticket code/)).not.toBeInTheDocument();
});

test('a booking for a cancelled showtime says so and does not offer its seats again', async () => {
  mockBooking(() => ({ ...booking, status: 'cancelled', refund: 'done', showCancelled: true }));
  open('/bookings/b1');
  expect(await screen.findByText('The cinema cancelled this showtime. Your payment was refunded in full.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Choose seats again' })).not.toBeInTheDocument();
});

test('a wheelchair space is named on the ticket', async () => {
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { ...booking, status: 'confirmed', seats: [{ ...booking.seats[0], wheelchair: true }, booking.seats[1]] }));
  open('/bookings/b1');
  expect(await screen.findByText('Seat A10 (wheelchair space), Premium')).toBeInTheDocument();
  expect(screen.getByText('Seat A2, Standard')).toBeInTheDocument();
});

test('friends are told the plan and where to book, but never the reference', async () => {
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  mockBooking(() => ({ ...booking, status: 'confirmed' }));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Tell friends' }));
  const [shared] = share.mock.lastCall;
  delete navigator.share;
  expect(shared.url).toBe(`${window.location.origin}/shows/s1`);
  expect(shared.text).toMatch(/^I am going to see Night Train on Sat, 10 Jan, 6:30\spm, at Regal, 1 Main Road, Bhubaneswar\. I sit in Screen 1, seats A2, A10\. /);
  expect(JSON.stringify(shared)).not.toContain('ABCD2345');
  expect(JSON.stringify(shared)).not.toContain('b1');
});

test('there is nothing to tell friends about an unpaid or past booking', async () => {
  mockBooking(() => booking);
  open('/bookings/b1');
  await screen.findByRole('button', { name: /^Pay/ });
  expect(screen.queryByRole('button', { name: 'Tell friends' })).not.toBeInTheDocument();
  cleanup();
  mockBooking(() => ({ ...booking, status: 'confirmed', startsAt: '2020-01-10T13:00:00.000Z' }));
  open('/bookings/b1');
  await screen.findByRole('button', { name: 'Print ticket' });
  expect(screen.queryByRole('button', { name: 'Tell friends' })).not.toBeInTheDocument();
});

test('the ticket is emailed again, and a failure is explained', async () => {
  mockBooking(() => ({ ...booking, status: 'confirmed' }));
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { sentTo: 'asha@example.com' } });
  open('/bookings/b1');
  const button = await screen.findByRole('button', { name: 'Email my ticket' });
  await userEvent.click(button);
  expect(post).toHaveBeenCalledExactlyOnceWith('/bookings/b1/email');
  expect(await screen.findByText('Your ticket was sent to asha@example.com.')).toBeInTheDocument();
  post.mockRejectedValueOnce(httpError(502, 'EMAIL_NOT_SENT', 'The email could not be sent.'));
  await userEvent.click(button);
  expect(await screen.findByText('The email could not be sent.')).toBeInTheDocument();
  expect(button).toBeEnabled();
});

test('a customer can say why they cancel a paid booking', async () => {
  mockBooking(() => ({ ...booking, status: 'confirmed', canCancel: true }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...booking, status: 'cancelled', refund: 'done' } });
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel this booking?' }));
  await userEvent.type(dialog.getByLabelText('Why are you cancelling?'), 'Ill today');
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel booking' }));
  expect(post).toHaveBeenCalledWith('/bookings/b1/cancel', { reason: 'Ill today' });
});

test('a paid ticket has the phone number of the cinema, and its message until the show', async () => {
  const paid = { ...booking, status: 'confirmed', secondsLeft: 0, cinemaPhone: '+91 674 123456', cinemaNotice: 'The lift is broken' };
  let answer = paid;
  mockBooking(() => answer);
  open('/bookings/b1');
  expect(await screen.findByRole('link', { name: 'Call +91 674 123456' })).toHaveAttribute('href', 'tel:+91674123456');
  expect(screen.getByText('The lift is broken')).toBeInTheDocument();
  cleanup();
  answer = { ...paid, startsAt: '2020-01-10T13:00:00.000Z' };
  open('/bookings/b1');
  expect(await screen.findByRole('link', { name: /^Call/ })).toBeInTheDocument();
  expect(screen.queryByText('The lift is broken')).not.toBeInTheDocument();
});

test('the ticket says when the show ends', async () => {
  mockBooking(() => ({ ...booking, status: 'confirmed' }));
  open('/bookings/b1');
  expect(await screen.findByText(/^Ends about 8:35\spm$/)).toBeInTheDocument();
});

test('a film can be rated from its ticket once the show is over, while it has a page', async () => {
  const seen = { ...booking, status: 'confirmed', movieId: 'm1', isFilmListed: true, startsAt: '2026-01-10T13:00:00.000Z', endsAt: '2026-01-10T15:05:00.000Z' };
  let answer = seen;
  mockBooking(() => answer);
  open('/bookings/b1');
  expect(await screen.findByRole('link', { name: 'Rate this film' })).toHaveAttribute('href', '/movies/m1#reviews');
  for (const other of [{ isFilmListed: false }, { endsAt: '2099-01-10T15:05:00.000Z' }, { status: 'cancelled' }]) {
    cleanup();
    answer = { ...seen, ...other };
    open('/bookings/b1');
    await screen.findByText('ABCD2345');
    expect(screen.queryByRole('link', { name: 'Rate this film' })).not.toBeInTheDocument();
  }
});

test('friends see an equal share that covers the total, and one seat has none', async () => {
  let stored = { ...booking, total: 50000, seats: [...booking.seats, { label: 'A3', category: 'standard', price: 20000 }] };
  mockBooking(() => stored);
  open('/bookings/b1');
  expect(await screen.findByText('Shared equally: ₹166.67 each')).toBeInTheDocument();
  for (const change of [{ seats: booking.seats.slice(0, 1) }, { status: 'cancelled' }]) {
    cleanup();
    stored = { ...booking, ...change };
    open('/bookings/b1');
    await screen.findByText('₹500.50');
    expect(screen.queryByText(/Shared equally/)).not.toBeInTheDocument();
  }
});

test('the ticket code is shown large, and the screen stays on only meanwhile', async () => {
  const release = vi.fn().mockResolvedValue();
  const request = vi.fn().mockResolvedValue({ release });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  mockBooking(() => ({ ...booking, status: 'confirmed' }));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Show large code' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Your ticket' }));
  expect(dialog.getByTitle('Large ticket code for booking ABCD2345')).toBeInTheDocument();
  expect(dialog.getByText('Seats A2, A10')).toBeInTheDocument();
  expect(request).toHaveBeenCalledExactlyOnceWith('screen');
  expect(release).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', { name: 'Close' }));
  await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  // A phone that saves power refuses, and the code appears all the same.
  request.mockRejectedValue(new Error('Low battery'));
  await userEvent.click(screen.getByRole('button', { name: 'Show large code' }));
  expect(screen.getByTitle('Large ticket code for booking ABCD2345')).toBeInTheDocument();
  delete navigator.wakeLock;
});

test('a used or past ticket needs no large code, and a browser that cannot keep the screen on shows it', async () => {
  let answer = { ...booking, status: 'confirmed', checkedInAt: '2027-01-10T12:30:00Z' };
  mockBooking(() => answer);
  open('/bookings/b1');
  expect(await screen.findByText('This ticket has been used. Enjoy the film.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Show large code' })).not.toBeInTheDocument();
  cleanup();
  answer = { ...booking, status: 'confirmed', startsAt: '2026-01-10T13:00:00.000Z', endsAt: '2026-01-10T15:05:00.000Z' };
  open('/bookings/b1');
  await screen.findByTitle('Ticket code for booking ABCD2345');
  expect(screen.queryByRole('button', { name: 'Show large code' })).not.toBeInTheDocument();
  cleanup();
  answer = { ...booking, status: 'confirmed' };
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Show large code' }));
  expect(screen.getByTitle('Large ticket code for booking ABCD2345')).toBeInTheDocument();
});

test('a cancelled or expired booking leads to other showtimes, while the film has a page', async () => {
  const listed = { ...booking, movieId: 'm1', isFilmListed: true };
  let answer;
  mockBooking(() => answer);
  for (const [change, offered] of [
    [{ status: 'expired' }, true],
    [{ status: 'cancelled', showCancelled: true }, true],
    [{ status: 'cancelled', isFilmListed: false }, false],
    [{ status: 'confirmed' }, false],
    [{ status: 'pending' }, false],
  ]) {
    answer = { ...listed, ...change };
    open('/bookings/b1');
    await screen.findByText('ABCD2345');
    const link = screen.queryByRole('link', { name: 'See other showtimes' });
    if (offered) expect(link).toHaveAttribute('href', '/movies/m1');
    else expect(link).not.toBeInTheDocument();
    cleanup();
  }
});

test('a paid booking says until when it can be cancelled, and nothing once it is too late', async () => {
  // Half past one at night in India, so the last moment is on the day before.
  const paid = { ...booking, status: 'confirmed', secondsLeft: 0, startsAt: '2099-01-10T20:00:00.000Z' };
  let answer = paid;
  mockBooking(() => answer);
  open('/bookings/b1');
  expect(await screen.findByText(/^You can cancel for a full refund until Sat, 10 Jan, 11:30\spm\.$/)).toBeInTheDocument();
  for (const next of [{ ...paid, canCancel: false }, booking]) {
    cleanup();
    answer = next;
    open('/bookings/b1');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText(/full refund/)).not.toBeInTheDocument();
  }
});

test('more seats can be booked from a paid ticket until the show starts', async () => {
  let current = { ...booking, status: 'confirmed', isFilmListed: true };
  mockBooking(() => current);
  open('/bookings/b1');
  expect(await screen.findByRole('link', { name: 'Book more seats' })).toHaveAttribute('href', '/shows/s1');
  for (const change of [{ startsAt: '2020-01-10T13:00:00.000Z' }, { status: 'pending' }, { isFilmListed: false }]) {
    cleanup();
    current = { ...booking, status: 'confirmed', isFilmListed: true, ...change };
    open('/bookings/b1');
    await screen.findByText('ABCD2345');
    expect(screen.queryByRole('link', { name: 'Book more seats' })).not.toBeInTheDocument();
  }
});

test('a ticket leads to its film and cinema while they have a page', async () => {
  let answer = { ...booking, status: 'confirmed', movieId: 'm1', cinemaId: 'k1', isFilmListed: true, isCinemaListed: true };
  mockBooking(() => answer);
  open('/bookings/b1');
  expect(await screen.findByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/movies/m1');
  expect(screen.getByRole('link', { name: 'Regal' })).toHaveAttribute('href', '/cinemas/k1');
  expect(screen.getByText('Cinema').nextSibling).toHaveTextContent(/^Regal, Screen 1, /);
  cleanup();
  answer = { ...answer, isFilmListed: false, isCinemaListed: false };
  open('/bookings/b1');
  expect(await screen.findByRole('heading', { name: 'Night Train' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Night Train' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Regal' })).not.toBeInTheDocument();
});

test('a coming ticket shows where the seats are in the hall, also in words', async () => {
  const hall = ['A1', 'A2', 'A10', 'B1', 'B2', 'C2'].map((label) => seat(label));
  let answer = () => ({ items: hall });
  let ticket = { ...booking, status: 'confirmed', isFilmListed: true, seats: [{ label: 'B2', category: 'standard', price: 20000 }, { label: 'B1', category: 'standard', price: 20000 }, { label: 'C2', category: 'standard', price: 20000 }] };
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' } })[url.pathname] ?? (url.pathname === '/shows/s1/seats' ? answer() : ticket));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'See where you sit' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Screen 1' }));
  const plan = await dialog.findByRole('img', { name: 'Plan of the hall with your seats marked' });
  // The screen, and one shape for each seat.
  expect(plan.querySelectorAll('rect')).toHaveLength(7);
  expect(plan.querySelectorAll('rect.fill-curtain')).toHaveLength(3);
  expect(dialog.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['B1, B2: row 2 of 3 from the screen', 'C2: row 3 of 3 from the screen']);
  cleanup();
  answer = () => Promise.reject(httpError(500, 'X', 'Broken'));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'See where you sit' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  cleanup();
  ticket = { ...ticket, startsAt: '2020-01-10T13:00:00.000Z' };
  open('/bookings/b1');
  await screen.findByRole('button', { name: 'Print ticket' });
  expect(screen.queryByRole('button', { name: 'See where you sit' })).not.toBeInTheDocument();
});

test('the ticket says from when it is checked in, with the day after a night, until the show starts', async () => {
  let answer = { ...booking, status: 'confirmed', secondsLeft: 0 };
  mockBooking(() => answer);
  open('/bookings/b1');
  expect((await screen.findByText(/^Check-in from/)).textContent).toMatch(/^Check-in from 2:30\spm$/);
  cleanup();
  // Half past one at night, so check-in begins the evening before.
  answer = { ...answer, startsAt: '2099-01-10T20:00:00.000Z' };
  open('/bookings/b1');
  expect((await screen.findByText(/^Check-in from/)).textContent).toMatch(/^Check-in from Sat, 10 Jan, 9:30\spm$/);
  cleanup();
  for (const other of [{ startsAt: '2020-01-10T13:00:00.000Z' }, { status: 'cancelled' }]) {
    answer = { ...booking, status: 'confirmed', secondsLeft: 0, ...other };
    open('/bookings/b1');
    await screen.findByText('ABCD2345');
    expect(screen.queryByText(/^Check-in from/)).not.toBeInTheDocument();
    cleanup();
  }
});
test('a coming ticket is saved as a picture, and a browser that cannot make one says so', async () => {
  ticketPicture.mockResolvedValueOnce('png').mockRejectedValueOnce(new TypeError('No canvas'));
  const movieTitle = 'A '.repeat(40);
  let answer = { ...booking, movieTitle, status: 'confirmed' };
  mockBooking(() => answer);
  open('/bookings/b1');
  const button = await screen.findByRole('button', { name: 'Save as picture' });
  await userEvent.click(button);
  const [code, lines] = ticketPicture.mock.lastCall;
  expect(code).toBe(screen.getByTitle('Ticket code for booking ABCD2345').closest('svg'));
  expect(lines[0]).toBe('ABCD2345');
  expect(lines[1]).toHaveLength(45);
  expect(lines.at(-1)).toBe('Seats A2, A10');
  expect(saveFile).toHaveBeenCalledExactlyOnceWith('ticket-ABCD2345.png', 'image/png', 'png');
  await userEvent.click(button);
  expect(await screen.findByText(/cannot make the picture/)).toBeInTheDocument();
  cleanup();
  answer = { ...answer, checkedInAt: '2027-01-10T12:30:00Z' };
  open('/bookings/b1');
  await screen.findByText('This ticket has been used. Enjoy the film.');
  expect(screen.queryByRole('button', { name: 'Save as picture' })).not.toBeInTheDocument();
});
