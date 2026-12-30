import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const list = (items, pages = 1) => ({ items, page: 1, pages, total: items.length });
const mockBookings = (answer) => mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : answer(url.searchParams)));

test('upcoming and past bookings are shown separately and link to their details', async () => {
  mockBookings((query) => list([query.get('when') === 'past' ? { ...booking, id: 'b0', movieTitle: 'Old Film', status: 'expired' } : booking]));
  const router = open('/bookings');
  const row = (await screen.findByRole('link', { name: 'Night Train' })).closest('li');
  expect(within(row).getByText('Waiting for payment')).toBeInTheDocument();
  expect(within(row).getByText('2 seats, ₹500.50')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Past' }));
  expect(await screen.findByRole('link', { name: 'Old Film' })).toHaveAttribute('href', '/bookings/b0');
  expect(screen.queryByRole('link', { name: 'Night Train' })).not.toBeInTheDocument();
  expect(router.state.location.search).toBe('?when=past');
});

test('changing the page keeps the chosen tab', async () => {
  mockBookings(() => list([booking], 2));
  const router = open('/bookings?when=past');
  await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
  expect(router.state.location.search).toBe('?when=past&page=2');
});

test('an empty list suggests films, and a failure offers a retry', async () => {
  mockBookings((query) => (query.get('when') === 'past' ? Promise.reject(httpError(500, 'X', 'Broken')) : list([])));
  open('/bookings');
  expect(await screen.findByRole('heading', { name: 'No upcoming bookings' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Past' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
});

test('a search is sent, survives the other tab and can be cleared', async () => {
  const seen = [];
  mockBookings((query) => {
    seen.push(Object.fromEntries(query));
    return list(query.get('q') ? [] : [booking]);
  });
  const router = open('/bookings?page=2');
  await userEvent.type(await screen.findByLabelText('Film, cinema or booking reference'), ' puri {Enter}');
  expect(await screen.findByRole('heading', { name: 'No booking matches this search' })).toBeInTheDocument();
  expect(seen.at(-1)).toEqual({ when: 'upcoming', q: 'puri', page: '1' });
  await userEvent.click(screen.getByRole('button', { name: 'Past' }));
  expect(router.state.location.search).toBe('?when=past&q=puri');
  await userEvent.click(await screen.findByRole('button', { name: 'Clear the search' }));
  expect(await screen.findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
  expect(router.state.location.search).toBe('?when=past');
});

test('cancelled bookings have their own list, and an unknown one means upcoming', async () => {
  const seen = [];
  mockBookings((query) => {
    seen.push(query.get('when'));
    return list([]);
  });
  const router = open('/bookings?when=toString');
  expect(await screen.findByRole('heading', { name: 'No upcoming bookings' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancelled or expired' }));
  expect(await screen.findByRole('heading', { name: 'No cancelled bookings' })).toBeInTheDocument();
  expect(router.state.location.search).toBe('?when=cancelled');
  expect(seen).toEqual(['upcoming', 'cancelled']);
});

test('only paid shows that still have to begin say how many days away they are', async () => {
  const soon = { ...booking, startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString() };
  const rows = [{ ...soon, id: 'b1', status: 'confirmed' }, { ...soon, id: 'b2', status: 'pending' }, { ...soon, id: 'b3', status: 'confirmed', startsAt: '2026-01-10T13:00:00Z' }];
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { items: rows, page: 1, pages: 1, total: 3 }));
  open('/bookings');
  expect(await screen.findAllByText(/\(.*days?.*\)/)).toHaveLength(1);
  expect(screen.getByText(/\(in 5 days\)/)).toBeInTheDocument();
});

test('an unpaid booking shows the time left, and the list renews when it is up', async () => {
  vi.useFakeTimers();
  let items = [{ ...booking, secondsLeft: 62 }, { ...booking, id: 'b2', movieTitle: 'Paid Film', status: 'confirmed', secondsLeft: 0 }];
  mockBookings(() => list(items));
  open('/bookings');
  await act(() => vi.advanceTimersByTimeAsync(0));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  // Only the unpaid one counts down.
  expect(screen.getByRole('timer')).toHaveTextContent('1:01');
  expect(screen.getByRole('timer').closest('li')).toHaveTextContent(/Night Train.*left to pay/);
  items = items.slice(1);
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  expect(screen.queryByRole('link', { name: 'Night Train' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Paid Film' })).toBeInTheDocument();
  vi.useRealTimers();
});
