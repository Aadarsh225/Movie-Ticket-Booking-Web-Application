import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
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
