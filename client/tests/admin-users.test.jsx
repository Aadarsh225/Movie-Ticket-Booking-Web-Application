import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const boss = { id: 'u1', name: 'Boss', email: 'boss@example.com', role: 'admin', createdAt: '2026-01-05T20:00:00Z' };
const ravi = { id: 'u2', name: 'Ravi', email: 'ravi@example.com', role: 'user', createdAt: '2026-02-05T10:00:00Z' };

test('a user is promoted only after confirming', async () => {
  mockAdminApi(() => page([boss, ravi]));
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ...ravi, role: 'admin' } });
  open('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Make admin: Ravi' }));
  expect(patch).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Make administrator?' })).getByRole('button', { name: 'Make admin' }));
  expect(patch).toHaveBeenCalledWith('/admin/users/u2', { role: 'admin' });
  expect(await screen.findByText('Ravi is now an administrator.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a refusal is explained in the dialog', async () => {
  mockAdminApi(() => page([boss]));
  vi.spyOn(api, 'patch').mockRejectedValue(httpError(409, 'LAST_ADMIN', 'This is the only administrator.'));
  open('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove admin access: Boss' }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove access' }));
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('This is the only administrator.');
});

test('searching returns to the first page, and paging keeps the search', async () => {
  const get = mockAdminApi(() => page([ravi], 3));
  const router = open('/admin/users?page=2');
  await userEvent.type(await screen.findByLabelText('Name or email'), ' ravi {Enter}');
  expect(router.state.location.search).toBe('?q=ravi');
  await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
  expect(router.state.location.search).toBe('?q=ravi&page=2');
  expect(get.mock.lastCall[0]).toBe('/admin/users?q=ravi&page=2');
});
