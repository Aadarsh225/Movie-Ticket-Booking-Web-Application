import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { adminShow, httpError, mockAdminApi, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const stats = {
  total: { revenue: 1234567800, bookings: 1500, tickets: 4200 },
  today: { revenue: 50050, bookings: 1, tickets: 2 },
  week: { revenue: 112500, bookings: 3, tickets: 4, customers: 6 },
  weekBefore: { revenue: 100000, bookings: 3, tickets: 5, customers: 4 },
  customers: 9,
  activeMovies: 12,
  upcomingShows: 40,
  lastShowAt: '2099-01-10T13:00:00Z',
  refundsDue: 0,
};
const answer = (url) => (url.pathname === '/admin/reports/stats' ? stats : page([adminShow]));

test('administrators see the admin link and the shows of today', async () => {
  mockAdminApi(answer);
  open('/admin');
  const table = await screen.findByRole('region', { name: 'Showing today' });
  expect(within(table).getByText('23 of 126')).toBeInTheDocument();
  expect(within(table).getByText('5 of 23')).toBeInTheDocument();
  expect(within(table).getByText('6:30 pm')).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'Door list for Night Train, 6:30 pm, Regal, Screen 1' })).toHaveAttribute('href', '/admin/shows/s1/door');
  expect(screen.getByText('Revenue today').parentElement).toHaveTextContent('₹500.50');
  expect(screen.getByText('Total revenue').parentElement).toHaveTextContent('₹1,23,45,678');
  expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Admin' })).toBeInTheDocument();
});

test('customers see neither the link nor the page, and nothing is requested', async () => {
  const get = mockApi(() => ({ id: 'u1', role: 'user' }));
  open('/admin');
  expect(await screen.findByRole('heading', { level: 1, name: 'Administrators only' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url).filter((url) => url !== '/notice')).toEqual(['/me']);
});

test('one failed part can be retried while the rest stays usable', async () => {
  let working = false;
  mockAdminApi((url) => (url.pathname === '/admin/shows' || working ? answer(url) : Promise.reject(httpError(500, 'X', 'Broken'))));
  open('/admin');
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  expect(await screen.findByRole('region', { name: 'Showing today' })).toBeInTheDocument();
  working = true;
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Total revenue')).toBeInTheDocument();
});

test('the announcement is shown on every page and can be changed', async () => {
  mockAdminApi(answer, 'Closed on Friday');
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { text: 'Open again' } });
  open('/admin');
  expect(await screen.findByRole('complementary', { name: 'Announcement' })).toHaveTextContent('Closed on Friday');
  const field = await screen.findByLabelText('Message');
  expect(field).toHaveValue('Closed on Friday');
  await userEvent.clear(field);
  await userEvent.type(field, 'Open again');
  await userEvent.click(screen.getByRole('button', { name: 'Save announcement' }));
  expect(put).toHaveBeenCalledWith('/admin/notice', { text: 'Open again', lastDay: null });
  // Closed here, because both messages are the same and each disappears by itself after a while.
  await userEvent.click(await screen.findByRole('button', { name: 'Dismiss notification' }));
  fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2099-01-10' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save announcement' }));
  expect(put).toHaveBeenLastCalledWith('/admin/notice', { text: 'Open again', lastDay: '2099-01-10' });
  expect(await screen.findByText('Visitors see the announcement within a minute.')).toBeInTheDocument();
});

test('without an announcement there is no empty bar', async () => {
  mockAdminApi(answer);
  open('/admin');
  await screen.findByLabelText('Message');
  expect(screen.queryByRole('complementary', { name: 'Announcement' })).not.toBeInTheDocument();
});

test('the last 7 days are compared with the 7 days before, also when nothing was sold', async () => {
  let shown = stats;
  mockAdminApi((url) => (url.pathname === '/admin/reports/stats' ? shown : page([])));
  open('/admin');
  expect(await screen.findByText('₹1,125')).toBeInTheDocument();
  expect(screen.getByText('13% more than in the 7 days before')).toBeInTheDocument();
  expect(screen.getByText('20% less than in the 7 days before')).toBeInTheDocument();
  expect(screen.getByText('The same as in the 7 days before')).toBeInTheDocument();
  expect(screen.getByText('New customers').parentElement).toHaveTextContent('New customers650% more than in the 7 days before');
  expect(screen.getByRole('link', { name: 'New customers: 6' })).toHaveAttribute('href', '/admin/users?group=new');
  cleanup();
  shown = { ...stats, week: { revenue: 0, bookings: 0, tickets: 0, customers: 0 }, weekBefore: { revenue: 0, bookings: 0, tickets: 0, customers: 0 } };
  open('/admin');
  expect(await screen.findAllByText('Also nothing in the 7 days before')).toHaveLength(4);
});

test.each([['Quiet showtimes', '/admin/shows/quiet'], ['Nearly full showtimes', '/admin/shows/busy']])('%s are listed only when there are some', async (name, path) => {
  let found = [adminShow];
  mockAdminApi((url) => (url.pathname === path ? { items: found } : url.pathname === '/admin/reports/stats' ? stats : page([])));
  open('/admin');
  const table = within(await screen.findByRole('region', { name }));
  expect(table.getByRole('row', { name: /^Sun, 10 Jan, 6:30\spm Night Train Regal, Screen 1 23 of 126$/ })).toBeInTheDocument();
  expect(table.getByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/admin/shows?date=2027-01-10&cinemaId=k1&movieId=m1');
  cleanup();
  found = [];
  open('/admin');
  await screen.findByText('There are no showtimes today.');
  expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
});

test('staff are told when the showtimes run out within a week, or are all over', async () => {
  let shown = stats;
  mockAdminApi((url) => (url.pathname === '/admin/reports/stats' ? shown : page([])));
  open('/admin');
  await screen.findByText('Total revenue');
  expect(screen.queryByRole('link', { name: /Plan/ })).not.toBeInTheDocument();
  cleanup();
  shown = { ...stats, lastShowAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString() };
  open('/admin');
  expect(await screen.findByRole('link', { name: /^The last showtime is on .+\. Plan more$/ })).toHaveAttribute('href', '/admin/shows');
  cleanup();
  shown = { ...stats, upcomingShows: 0, lastShowAt: null };
  open('/admin');
  expect(await screen.findByRole('link', { name: 'There are no upcoming showtimes. Plan some' })).toBeInTheDocument();
});

test('refunds that have not gone through are pointed out', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/reports/stats' ? { ...stats, refundsDue: 2 } : page([])));
  open('/admin');
  expect(await screen.findByRole('link', { name: '2 refunds have not gone through' })).toHaveAttribute('href', '/admin/bookings?refund=due');
});

test('films without showtimes are counted, unless there are no showtimes at all', async () => {
  let current = { ...stats, unplannedMovies: 3 };
  mockAdminApi((url) => (url.pathname === '/admin/reports/stats' ? current : page([adminShow])));
  open('/admin');
  expect(await screen.findByRole('link', { name: '3 films have no showtimes' })).toHaveAttribute('href', '/admin/movies?state=unplanned');
  cleanup();
  current = { ...current, lastShowAt: null };
  open('/admin');
  expect(await screen.findByRole('link', { name: 'There are no upcoming showtimes. Plan some' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /have no showtimes/ })).not.toBeInTheDocument();
});

test('the numbers of today are shared as they are on the page, once they are loaded', async () => {
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  let working = false;
  mockAdminApi((url) => (url.pathname === '/admin/shows' || working ? answer(url) : Promise.reject(httpError(500, 'X', 'Broken'))));
  open('/admin');
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: "Share today's numbers" })).not.toBeInTheDocument();
  working = true;
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await userEvent.click(await screen.findByRole('button', { name: "Share today's numbers" }));
  const [{ text }] = share.mock.lastCall;
  expect(text).toMatch(/^\w+, \d+ \w+, until \d+:\d\d\s[ap]m: ₹500\.50, 2 tickets, 1 booking\nLast 7 days: ₹1,125, 4 tickets, 3 bookings$/);
  delete navigator.share;
});
