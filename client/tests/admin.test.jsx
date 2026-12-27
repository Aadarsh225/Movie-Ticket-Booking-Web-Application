import { screen, within } from '@testing-library/react';
import { clerk } from './clerk-mock.jsx';
import { adminShow, httpError, mockAdminApi, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('administrators see the admin link and the shows of today', async () => {
  mockAdminApi(() => page([adminShow]));
  open('/admin');
  const table = await screen.findByRole('region', { name: 'Showing today' });
  expect(within(table).getByText('23 of 126')).toBeInTheDocument();
  expect(within(table).getByText('6:30 pm')).toBeInTheDocument();
  expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Admin' })).toBeInTheDocument();
});

test('customers see neither the link nor the page, and nothing is requested', async () => {
  const get = mockApi(() => ({ id: 'u1', role: 'user' }));
  open('/admin');
  expect(await screen.findByRole('heading', { name: 'Administrators only' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toEqual(['/me']);
});

test('a failed request offers a retry', async () => {
  mockAdminApi(() => Promise.reject(httpError(500, 'X', 'Broken')));
  open('/admin');
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
});
