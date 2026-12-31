import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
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

test('every booking is downloaded as a spreadsheet, the latest show first, after a failed try', async () => {
  const own = { movieTitle: 'Night, Train', cinemaName: 'Regal', screenName: 'Screen 1', startsAt: '2027-01-10T13:00:00Z', status: 'confirmed', reference: 'PAID2345', totalInRupees: 500.5, seats: [{ label: 'A1' }, { label: 'A2' }], snacks: [{ name: 'Popcorn', quantity: 2 }] };
  let broken = true;
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname !== '/me/data') return list([booking]);
    if (broken) throw httpError(500, 'X', 'Broken');
    return { bookings: [{ ...own, startsAt: '2026-01-10T20:00:00Z', status: 'cancelled', reference: 'OLD22222', movieTitle: '=Old', snacks: [] }, own] };
  });
  open('/bookings');
  const button = await screen.findByRole('button', { name: 'Download all bookings as spreadsheet' });
  await userEvent.click(button);
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  expect(saveFile).not.toHaveBeenCalled();
  broken = false;
  await userEvent.click(button);
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
  const [name, type, text] = saveFile.mock.calls[0];
  expect([name, type]).toEqual(['my-bookings.csv', 'text/csv']);
  expect(text.trimEnd().split('\r\n').slice(1)).toEqual(['"Night, Train",2027-01-10 18:30,Regal,Screen 1,"A1, A2",2 x Popcorn,500.50,Confirmed,PAID2345', "'=Old,2026-01-11 01:30,Regal,Screen 1,\"A1, A2\",,500.50,Cancelled,OLD22222"]);
});

test('past bookings are narrowed to a year, which another list forgets', async () => {
  const get = mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/me/habits': { years: ['2027', '2026'] } })[url.pathname] ?? list(url.searchParams.get('year') === '2026' ? [] : [booking]));
  const router = open('/bookings');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByLabelText('Seen in')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Past' }));
  await userEvent.selectOptions(await screen.findByLabelText('Seen in'), '2026');
  expect(router.state.location.search).toBe('?when=past&year=2026');
  expect(await screen.findByText('You have no past bookings from 2026.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/bookings?when=past&year=2026&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
  expect(router.state.location.search).toBe('?when=upcoming');
});
