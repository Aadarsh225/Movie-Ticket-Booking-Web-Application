import { cleanup, screen, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, movie, open, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const list = (items, total = items.length) => ({ items, page: 1, pages: 1, total });
const other = { ...movie, id: 'm2', title: 'Salt Road' };

function mockHome(sections) {
  return mockApi((url) => {
    const answer = sections[url.searchParams.get('section') ?? 'popular'] ?? list([]);
    return answer instanceof Error ? Promise.reject(answer) : answer;
  });
}

test('the visitor can switch between featured movies', async () => {
  mockHome({ featured: list([movie, other]) });
  open('/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Night Train' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Salt Road' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Salt Road' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View movie' })).toHaveAttribute('href', '/movies/m2');
});

test('an empty catalogue still gives a useful page', async () => {
  mockHome({});
  open('/');
  expect(await screen.findByRole('heading', { level: 1, name: 'The best seat is still free' })).toBeInTheDocument();
  expect(await screen.findByText(/No showtimes are open/)).toBeInTheDocument();
  expect(await screen.findByText('No movies have been added yet.')).toBeInTheDocument();
});

test('one failing section does not hide the others', async () => {
  mockHome({ featured: httpError(500), 'now-showing': httpError(500, 'X', 'Broken'), popular: list([movie], 9) });
  open('/');
  const now = await screen.findByRole('region', { name: 'Now showing' });
  expect(await within(now).findByRole('alert')).toHaveTextContent('Broken');
  const popular = screen.getByRole('region', { name: 'Popular' });
  expect(await within(popular).findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
  expect(within(popular).getByRole('link', { name: 'See all 9, Popular' })).toHaveAttribute('href', '/movies?sort=popular');
});

test('searching opens the movie list with the typed title', async () => {
  mockApi((url) => (url.pathname === '/movies/filters' ? { genres: [], languages: [] } : list([])));
  const router = open('/');
  await userEvent.type(await screen.findByLabelText('Search for a movie or actor'), ' tom & jerry {Enter}');
  await screen.findByRole('heading', { level: 1, name: 'Movies' });
  expect(new URLSearchParams(router.state.location.search).get('q')).toBe('tom & jerry');
});

test('best sellers appear only when tickets were sold this week', async () => {
  mockHome({ 'best-sellers': list([other]) });
  open('/');
  expect(within(await screen.findByRole('region', { name: 'Best sellers this week' })).getByRole('link', { name: 'Salt Road' })).toBeInTheDocument();
  cleanup();
  vi.restoreAllMocks();
  mockHome({ 'best-sellers': httpError(500) });
  open('/');
  await screen.findByText('No movies have been added yet.');
  expect(screen.queryByRole('region', { name: 'Best sellers this week' })).not.toBeInTheDocument();
});

test('an unpaid booking whose time runs out first is offered, and goes when the time is up', async () => {
  clerk.state.signedIn = true;
  let bookings = [{ ...booking, status: 'confirmed' }, { ...booking, id: 'b2', movieTitle: 'Later', secondsLeft: 300 }, { ...booking, id: 'b3', movieTitle: 'First', secondsLeft: 1 }];
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    return url.pathname === '/bookings' ? list(bookings) : list([]);
  });
  open('/');
  const section = await screen.findByRole('region', { name: 'Unfinished booking' });
  expect(section).toHaveTextContent(/First, .*2 seats/);
  expect(within(section).getByRole('link', { name: 'Finish booking' })).toHaveAttribute('href', '/bookings/b3');
  bookings = [bookings[0]];
  await waitForElementToBeRemoved(section);
});

test('a visitor who is not signed in is asked nothing about bookings', async () => {
  const get = mockHome({});
  open('/');
  await screen.findByText('No movies have been added yet.');
  expect(get.mock.calls.filter(([url]) => /^\/(bookings|me)/.test(url))).toEqual([]);
});

test('films picked for a customer appear only when there are some', async () => {
  clerk.state.signedIn = true;
  let picks = [other];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/me/picks': { items: picks } })[url.pathname] ?? list([]));
  open('/');
  expect(within(await screen.findByRole('region', { name: 'Picked for you' })).getByRole('link', { name: 'Salt Road' })).toHaveAttribute('href', '/movies/m2');
  cleanup();
  picks = [];
  open('/');
  await screen.findByText('No movies have been added yet.');
  expect(screen.queryByRole('region', { name: 'Picked for you' })).not.toBeInTheDocument();
});

test('the next film is the earliest paid one, and leads to its ticket', async () => {
  clerk.state.signedIn = true;
  let bookings = [booking, { ...booking, id: 'b2', movieTitle: 'Salt Road', status: 'confirmed' }, { ...booking, id: 'b3', movieTitle: 'Later', status: 'confirmed' }];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/bookings': list(bookings) })[url.pathname] ?? list([]));
  open('/');
  const section = await screen.findByRole('region', { name: 'Your next film' });
  expect(within(section).getByRole('heading', { name: 'Your next film: Salt Road' })).toBeInTheDocument();
  expect(within(section).getByRole('link', { name: 'Show ticket' })).toHaveAttribute('href', '/bookings/b2');
  expect(new URL(within(section).getByRole('link', { name: /^Find it on the map/ }).href).searchParams.get('query')).toBe(`${booking.cinemaName}, ${booking.cinemaAddress}`);
  expect(screen.getByRole('region', { name: 'Unfinished booking' })).toBeInTheDocument();
  cleanup();
  bookings = [];
  open('/');
  await screen.findByText('No movies have been added yet.');
  expect(screen.queryByRole('region', { name: 'Your next film' })).not.toBeInTheDocument();
});

test('the next seven days lead to their films, in the days of the cinema', async () => {
  mockHome({});
  // Already 1 January in India.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T19:00:00Z') });
  try {
    open('/');
    const days = within(await screen.findByRole('navigation', { name: 'Films by day' })).getAllByRole('link');
    expect(days.map((link) => link.getAttribute('href').slice(-10))).toEqual(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']);
    expect(days.slice(0, 3).map((link) => link.textContent)).toEqual(['Today', 'Tomorrow', 'Sun, 3 Jan']);
    expect(days[0]).toHaveAttribute('href', '/movies?date=2027-01-01');
  } finally {
    vi.useRealTimers();
  }
});

test('shows that begin soon lead to their seats, for the remembered city', async () => {
  const get = mockApi(() => list([]), '', [], [show]);
  open('/');
  const soon = within(await screen.findByRole('region', { name: 'Starting soon' }));
  expect(soon.getByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/shows/s1');
  expect(soon.getByText('6:30 pm')).toBeInTheDocument();
  expect(soon.getByText('Regal, Bhubaneswar')).toBeInTheDocument();
  cleanup();
  localStorage.setItem('city', 'Puri');
  open('/');
  expect(await screen.findByRole('region', { name: 'Starting soon in Puri' })).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/shows/soon?city=Puri');
  localStorage.clear();
});

test('the next film says how many days away it is, by the calendar in India', async () => {
  clerk.state.signedIn = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T18:00:00Z') });
  try {
    for (const [startsAt, words] of [
      ['2027-01-10T18:20:00Z', 'Sun, 10 Jan (today), 11:50 pm'],
      ['2027-01-10T18:45:00Z', 'Mon, 11 Jan (tomorrow), 12:15 am'],
      ['2027-01-15T13:00:00Z', 'Fri, 15 Jan (in 5 days), 6:30 pm'],
    ]) {
      mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/bookings': list([{ ...booking, status: 'confirmed', startsAt }]) })[url.pathname] ?? list([]));
      open('/');
      expect(await screen.findByRole('region', { name: 'Your next film' })).toHaveTextContent(words);
      cleanup();
    }
  } finally {
    vi.useRealTimers();
  }
});

test('the latest good reviews lead to their films', async () => {
  mockApi(() => list([]), '', [], [], [{ id: 'r1', rating: 4, text: 'Tense until the end.', author: 'Asha', movie: { id: 'm1', title: 'Night Train' } }]);
  open('/');
  const says = within(await screen.findByRole('region', { name: 'What viewers say' }));
  expect(says.getByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/movies/m1');
  expect(says.getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
  expect(says.getByText('Tense until the end.')).toBeInTheDocument();
  expect(says.getByText('Asha')).toBeInTheDocument();
});
test('the film seen last can be rated, for two weeks after the show', async () => {
  clerk.state.signedIn = true;
  const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  let films = list([{ id: 'm2', title: 'Salt Road', lastSeen: daysAgo(13) }, { id: 'm1', title: 'Night Train', lastSeen: daysAgo(13.5) }]);
  const get = mockApi((url) => {
    if (url.pathname === '/me/films' && films instanceof Error) throw films;
    return { '/me': { id: 'u1', role: 'user' }, '/me/films': films }[url.pathname] ?? list([]);
  });
  open('/');
  const section = await screen.findByRole('region', { name: 'Rate a film' });
  expect(within(section).getByRole('heading', { name: 'How was Salt Road?' })).toBeInTheDocument();
  expect(within(section).getByRole('link', { name: 'Rate this film' })).toHaveAttribute('href', '/movies/m2#reviews');
  for (const answer of [list([{ id: 'm2', title: 'Salt Road', lastSeen: daysAgo(15) }]), list([]), httpError(500)]) {
    cleanup();
    films = answer;
    get.mockClear();
    open('/');
    await screen.findByText('No movies have been added yet.');
    await vi.waitFor(() => expect(get.mock.calls.map(([url]) => url)).toContain('/me/films?show=unrated'));
    expect(screen.queryByRole('region', { name: 'Rate a film' })).not.toBeInTheDocument();
  }
});

test('unpaid seats are let go from the home page after a question, and a failure can be tried again', async () => {
  clerk.state.signedIn = true;
  let bookings = [booking];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/bookings': list(bookings) })[url.pathname] ?? list([]));
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/');
  const section = await screen.findByRole('region', { name: 'Unfinished booking' });
  await userEvent.click(within(section).getByRole('button', { name: 'Let the seats go' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Let the seats go?' }));
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', { name: 'Let them go' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Broken');
  post.mockImplementation(async () => {
    bookings = [];
    return { data: { ...booking, status: 'cancelled' } };
  });
  await userEvent.click(dialog.getByRole('button', { name: 'Let them go' }));
  expect(post).toHaveBeenLastCalledWith('/bookings/b1/cancel');
  expect(await screen.findByText('Your seats are free for others again.')).toBeInTheDocument();
  await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'Unfinished booking' })).not.toBeInTheDocument());
  expect(screen.getByRole('main')).toHaveFocus();
});
