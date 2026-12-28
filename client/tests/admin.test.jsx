import { fireEvent, screen, within } from '@testing-library/react';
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
  customers: 9,
  activeMovies: 12,
  upcomingShows: 40,
};
const answer = (url) => (url.pathname === '/admin/reports/stats' ? stats : page([adminShow]));

test('administrators see the admin link and the shows of today', async () => {
  mockAdminApi(answer);
  open('/admin');
  const table = await screen.findByRole('region', { name: 'Showing today' });
  expect(within(table).getByText('23 of 126')).toBeInTheDocument();
  expect(within(table).getByText('6:30 pm')).toBeInTheDocument();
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
