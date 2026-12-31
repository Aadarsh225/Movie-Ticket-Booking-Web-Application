import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { bestSeats } from '../src/components/seats/best-seats.js';
import { api } from '../src/lib/api.js';
import { formatPrice } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open, seat, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

const mockShow = (items) =>
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname.startsWith('/bookings')) return booking;
    if (url.pathname === '/snacks') return { items: [] };
    return url.pathname.endsWith('/seats') ? { items } : show;
  });

test('the page shows the showtime in cinema time and names every seat', async () => {
  mockShow([seat('A1'), seat('A2', { category: 'premium' }), seat('A3', { available: false })]);
  open('/shows/s1');
  expect(await screen.findByText(/Sun, 10 Jan, 6:30\spm/i)).toBeInTheDocument();
  // The name begins with the text on the seat, so that people who speak to their computer can choose it.
  expect(screen.getByRole('button', { name: 'A1, Standard, ₹200' })).toHaveTextContent(/^A1$/);
  expect(screen.getByRole('button', { name: 'A2, Premium, ₹300.50' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'A3, Standard, taken' })).toHaveAttribute('aria-disabled', 'true');
});

test('seats can be chosen and cleared, but taken seats cannot', async () => {
  mockShow([seat('A1'), seat('A2', { available: false })]);
  open('/shows/s1');
  const free = await screen.findByRole('button', { name: /^A1/ });
  const taken = screen.getByRole('button', { name: /^A2/ });
  await userEvent.click(free);
  await userEvent.click(taken);
  expect(free).toHaveAttribute('aria-pressed', 'true');
  expect(taken).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(free);
  expect(free).toHaveAttribute('aria-pressed', 'false');
});

test('arrow keys move across aisles and uneven rows, and Space chooses', async () => {
  mockShow([seat('A1'), seat('A4'), seat('B2'), seat('B3'), seat('B4')]);
  open('/shows/s1');
  const named = (label) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
  await screen.findByRole('button', { name: /^A1/ });
  named('A1').focus();
  await userEvent.keyboard('{ArrowRight}');
  expect(named('A4')).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}{ArrowDown}');
  expect(named('B4')).toHaveFocus();
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowUp}{ArrowUp}');
  expect(named('A1')).toHaveFocus();
  await userEvent.keyboard('{ArrowDown} ');
  expect(named('B2')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByRole('button', { name: /^[AB]\d/ }).filter((button) => button.tabIndex === 0)).toEqual([named('B2')]);
});

test('no more than ten seats can be chosen', async () => {
  mockShow(Array.from({ length: 11 }, (_, index) => seat(`A${index + 1}`)));
  open('/shows/s1');
  await screen.findByRole('button', { name: /^A1,/ });
  for (const button of screen.getAllByRole('button', { name: /^A\d/ })) await userEvent.click(button);
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(10);
  expect(screen.getByText('You can choose up to 10 seats in one booking.')).toBeInTheDocument();
});

test('the total follows the chosen seats and their types', async () => {
  mockShow([seat('A1'), seat('A2'), seat('B1', { category: 'premium' })]);
  open('/shows/s1');
  expect(await screen.findByText('Choose a seat to see the price.')).toBeInTheDocument();
  for (const label of ['A1', 'A2', 'B1']) await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
  const summary = screen.getByRole('region', { name: 'Your seats' });
  expect(summary).toHaveTextContent('Standard: A1, A22 × ₹200');
  expect(summary).toHaveTextContent('Total for 3 seats₹700.50');
  await userEvent.click(screen.getByRole('button', { name: /^B1/ }));
  expect(summary).toHaveTextContent('Total for 2 seats₹400');
});

test('a visitor signs in first and finds the same seats chosen afterwards', async () => {
  mockShow([seat('A1'), seat('A2'), seat('A3', { available: false })]);
  const router = open('/shows/s1?seats=A2,A3');
  expect(await screen.findByRole('button', { name: /^A2/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: /^A3/ })).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(screen.getByRole('button', { name: /^A1/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Sign in to book' }));
  expect(router.state.location.pathname).toBe('/sign-in');
  expect(new URLSearchParams(router.state.location.search).get('redirect_url')).toBe(`${window.location.origin}/shows/s1?seats=A1,A2`);
});

test('booking sends only the show and seats, then opens the review', async () => {
  clerk.state.signedIn = true;
  mockShow([seat('A1'), seat('A2')]);
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'b1' } });
  open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A1/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Review booking' }));
  expect(post).toHaveBeenCalledExactlyOnceWith('/bookings', { showId: 's1', seatIds: ['A1'] });
  expect(await screen.findByRole('heading', { name: 'Review your booking' })).toBeInTheDocument();
});

test('losing a seat while booking keeps the others chosen', async () => {
  clerk.state.signedIn = true;
  mockShow([seat('A1'), seat('A2')]);
  const taken = httpError(409, 'SEATS_TAKEN', 'No longer available: A1. Choose different seats.');
  taken.response.data.error.details = { seats: ['A1'] };
  vi.spyOn(api, 'post').mockRejectedValue(taken);
  open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A1/ }));
  await userEvent.click(screen.getByRole('button', { name: /^A2/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Review booking' }));
  expect(await screen.findByText(/No longer available: A1/)).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /^A1/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: /^A2/ })).toHaveAttribute('aria-pressed', 'true');
});

describe('live refresh', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

  test('a chosen seat taken by someone else is removed and explained', async () => {
    let items = [seat('A1'), seat('A2')];
    mockApi((url) => (url.pathname.endsWith('/seats') ? { items } : show));
    open('/shows/s1');
    await wait(0);
    fireEvent.click(screen.getByRole('button', { name: /^A1/ }));
    fireEvent.click(screen.getByRole('button', { name: /^A2/ }));
    items = [seat('A1', { available: false }), seat('A2')];
    await wait(5000);
    expect(screen.getByRole('button', { name: 'A1, Standard, taken' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /^A2/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Just taken by someone else: A1\./)).toBeInTheDocument();
    expect(screen.getByText('Total for 1 seat')).toBeInTheDocument();
  });

  test('a short outage keeps the page, but a withdrawn show ends it', async () => {
    let failure = null;
    const get = mockApi((url) => {
      if (!url.pathname.endsWith('/seats')) return show;
      return failure ? Promise.reject(failure) : { items: [seat('A1')] };
    });
    open('/shows/s1');
    await wait(0);
    failure = new Error('Network Error');
    await wait(5000);
    expect(screen.getByRole('button', { name: /^A1/ })).toBeInTheDocument();
    failure = httpError(404);
    await wait(5000);
    expect(screen.getByRole('heading', { name: 'Showtime not available' })).toBeInTheDocument();
    const calls = get.mock.calls.length;
    await wait(20000);
    expect(get.mock.calls).toHaveLength(calls);
  });

  test('a hidden tab does not ask for updates', async () => {
    const get = mockShow([seat('A1')]);
    open('/shows/s1');
    await wait(0);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const calls = get.mock.calls.length;
    await wait(15000);
    expect(get.mock.calls).toHaveLength(calls);
    hidden.mockReturnValue(false);
    await wait(5000);
    expect(get.mock.calls).toHaveLength(calls + 1);
  });
});

test('an unavailable showtime leads to other movies', async () => {
  mockApi(() => Promise.reject(httpError(404, 'SHOW_NOT_AVAILABLE')));
  open('/shows/old');
  expect(await screen.findByRole('heading', { name: 'Showtime not available' })).toBeInTheDocument();
});

test('prices show paise only when needed', () => {
  expect(formatPrice(12345600)).toBe('₹1,23,456');
  expect(formatPrice(20050)).toBe('₹200.50');
});

test.each([
  ['A', /^Adults only\. Everyone must be 18/],
  ['UA 16+', 'UA 16+, parental guidance for children under 16'],
])('the age rating %s is explained before booking', async (certificate, text) => {
  mockApi((url) => (url.pathname.endsWith('/seats') ? { items: [seat('A1')] } : { ...show, movie: { ...show.movie, certificate } }));
  open('/shows/s1');
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test('a sold-out show offers an email, but only while no seat is free', async () => {
  clerk.state.signedIn = true;
  let waiting = false;
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname.endsWith('/alert')) return { saved: waiting };
    if (url.pathname === '/movies/m1/shows') return { items: [] };
    return url.pathname.endsWith('/seats') ? { items: [seat('A1', { available: url.pathname.includes('s2') }), seat('A2', { available: false })] } : show;
  });
  const put = vi.spyOn(api, 'put').mockImplementation(async () => ({ data: { saved: (waiting = true) } }));
  const router = open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: 'Email me when a seat is free' }));
  expect(put).toHaveBeenCalledWith('/shows/s1/alert');
  expect(await screen.findByRole('button', { name: 'Stop waiting for a seat' })).toBeInTheDocument();
  await act(() => router.navigate('/shows/s2'));
  await screen.findByRole('button', { name: /^A1, Standard, ₹/ });
  expect(screen.queryByText('Every seat is taken.')).not.toBeInTheDocument();
});

test('a wheelchair space is named, explained when chosen and never suggested', async () => {
  mockShow([seat('A1', { wheelchair: true }), seat('A2')]);
  open('/shows/s1');
  const space = await screen.findByRole('button', { name: 'A1, Standard, wheelchair space, ₹200' });
  expect(screen.getByText('Wheelchair space')).toBeInTheDocument();
  expect(screen.queryByText(/Choose it only if/)).not.toBeInTheDocument();
  await userEvent.click(space);
  // Beside the price, where it cannot be covered.
  expect(screen.getByRole('region', { name: 'Your seats' })).toHaveTextContent('Choose it only if someone in your group uses a wheelchair');
  expect(bestSeats([seat('A1', { wheelchair: true }), seat('A2')], 'standard', 2)).toBeNull();
  expect(bestSeats([seat('A1', { wheelchair: true }), seat('A2')], 'standard', 1)).toMatchObject([{ id: 'A2' }]);
});

test('a note about the showtime is shown before choosing seats', async () => {
  mockApi((url) => (url.pathname.endsWith('/seats') ? { items: [seat('A1')] } : { ...show, note: 'Talk with the director' }));
  open('/shows/s1');
  expect(await screen.findByText('Talk with the director')).toBeInTheDocument();
});

test('the end of the show is told before choosing seats', async () => {
  mockShow([seat('A1')]);
  open('/shows/s1');
  expect(await screen.findByText(/^Ends about 8:35\spm$/)).toBeInTheDocument();
});

test('all chosen seats can be cleared at once, and the focus stays near', async () => {
  mockShow([seat('A1'), seat('A2')]);
  open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A1/ }));
  await userEvent.click(screen.getByRole('button', { name: /^A2/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Clear seats' }));
  expect(screen.getByText('Choose a seat to see the price.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^A1/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('region', { name: 'Your seats' })).toHaveFocus();
});

test('a sold-out show leads to the nearest others in the city that have free seats', async () => {
  const at = (id, startsAt, extra) => ({ ...show, id, startsAt, ...extra });
  const others = [
    show,
    at('far', '2027-01-14T13:00:00Z'),
    at('next', '2027-01-10T16:00:00Z'),
    at('full', '2027-01-10T17:00:00Z', { takenSeats: 100 }),
    at('elsewhere', '2027-01-10T13:30:00Z', { cinema: { ...show.cinema, city: 'Puri' } }),
    at('before', '2027-01-09T13:00:00Z'),
    at('later', '2027-01-12T13:00:00Z'),
    at('last', '2027-01-20T13:00:00Z'),
  ];
  mockApi((url) => {
    if (url.pathname === '/movies/m1/shows') return { items: others };
    return url.pathname.endsWith('/seats') ? { items: [seat('A1', { available: false })] } : show;
  });
  open('/shows/s1');
  const section = await screen.findByRole('region', { name: 'Other showtimes with free seats' });
  const links = within(section).getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['next', 'before', 'later', 'far'].map((id) => `/shows/${id}`));
  expect(links[0]).toHaveTextContent('Sun, 10 Jan, 9:30 pmRegal, 3D');
});

test('the free seats of each type are counted', async () => {
  mockShow([seat('A1'), seat('A2'), seat('A3', { available: false }), seat('B1', { category: 'premium', available: false })]);
  open('/shows/s1');
  const types = within(await screen.findByRole('list', { name: 'Seat types' }));
  expect(types.getByText('Standard ₹200, 2 free')).toBeInTheDocument();
  expect(types.getByText('Premium ₹300.50, 0 free')).toBeInTheDocument();
});

test('a show that is too close to be cancelled is announced before booking', async () => {
  let minutes = 80;
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    return url.pathname.endsWith('/seats') ? { items: [seat('A1')] } : { ...show, startsAt: new Date(Date.now() + minutes * 60_000).toISOString() };
  });
  open('/shows/s1');
  expect(await screen.findByText('This show begins in 1 h 20 min. Once paid, a booking for it cannot be cancelled.')).toBeInTheDocument();
  cleanup();
  minutes = 125;
  open('/shows/s1');
  await screen.findByRole('button', { name: /^A1/ });
  expect(screen.queryByText(/^This show begins in/)).not.toBeInTheDocument();
});

test('the chosen seats are shared with a link that opens the same seats', async () => {
  mockShow([seat('A1'), seat('A2'), seat('A3')]);
  const share = vi.fn(async () => {});
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A1/ }));
  await userEvent.click(screen.getByRole('button', { name: /^A3/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Share seats' }));
  delete navigator.share;
  const { text, url } = share.mock.calls[0][0];
  expect(text).toMatch(/^Shall we see Night Train on Sun, 10 Jan, 6:30\spm, at Regal\? I would take seats A1, A3\./);
  cleanup();
  open(url.replace(window.location.origin, ''));
  await screen.findByRole('button', { name: /^A1/ });
  expect(screen.getAllByRole('button', { pressed: true }).map((button) => button.textContent)).toEqual(['A1', 'A3']);
});
test('the chosen seats stay when the page is loaded again, except those taken meanwhile', async () => {
  mockShow([seat('A1'), seat('A2'), seat('A3')]);
  let router = open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A2/ }));
  await userEvent.click(screen.getByRole('button', { name: /^A3/ }));
  const inAddress = () => new URLSearchParams(router.state.location.search).get('seats');
  expect(inAddress()).toBe('A2,A3');
  const address = `/shows/s1${router.state.location.search}`;
  // The way back still leads to the page before this one.
  expect(router.state.historyAction).toBe('REPLACE');
  cleanup();
  mockShow([seat('A1'), seat('A2'), seat('A3', { available: false })]);
  router = open(address);
  expect(await screen.findByRole('button', { name: /^A2/, pressed: true })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
  expect(inAddress()).toBe('A2');
  await userEvent.click(screen.getByRole('button', { name: /^A2/ }));
  expect(router.state.location.search).toBe('');
});

test('the other times of the film at this cinema on the same day in India are one click away', async () => {
  const at = (id, startsAt, extra) => ({ ...show, id, startsAt, ...extra });
  const others = [show, at('late', '2027-01-10T18:00:00Z'), at('full', '2027-01-10T16:00:00Z', { takenSeats: 100 }), at('elsewhere', '2027-01-10T15:00:00Z', { cinema: { ...show.cinema, id: 'k9' } })];
  const get = mockApi((url) => {
    if (url.pathname === '/movies/m1/shows') return { items: others };
    return url.pathname.endsWith('/seats') ? { items: [seat('A1')] } : show;
  });
  open('/shows/s1');
  const links = within(await screen.findByRole('navigation', { name: 'Other times here on this day' })).getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/shows/late']);
  expect(links[0]).toHaveTextContent('11:30 pm 3D');
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies/m1/shows?date=2027-01-10');
});
