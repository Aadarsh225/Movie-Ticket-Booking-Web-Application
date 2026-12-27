import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { booking, mockAdminApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const user = { name: 'Asha Rao', email: 'asha@example.com' };
const paid = { ...booking, user, status: 'confirmed', reference: 'PAID2345' };
const list = [paid, { ...booking, user, id: 'b2', reference: 'WAIT2345' }, { ...booking, user, id: 'b3', reference: 'OLD23456', status: 'expired' }, { ...booking, user, id: 'b4', reference: 'OWED2345', status: 'cancelled', refund: 'due' }];

test('each booking offers only what is possible for it', async () => {
  mockAdminApi(() => page(list));
  open('/admin/bookings');
  await screen.findByRole('region', { name: 'Bookings' });
  const actions = within(screen.getByRole('region', { name: 'Bookings' })).getAllByRole('button');
  expect(actions.map((button) => button.getAttribute('aria-label'))).toEqual(['Cancel and refund: PAID2345', 'Cancel: WAIT2345', 'Retry refund: OWED2345']);
});

test.each([
  ['done', 'PAID2345 was cancelled and refunded.'],
  ['due', /the refund did not go through/],
])('after confirming, a refund that is %s is reported', async (refund, message) => {
  mockAdminApi(() => page(list));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...paid, status: 'cancelled', refund } });
  open('/admin/bookings');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel and refund: PAID2345' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel this booking?' }));
  expect(dialog.getByText(/₹500.50 will be returned to Asha Rao/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel and refund' }));
  expect(post).toHaveBeenCalledWith('/admin/bookings/b1/cancel');
  expect(await screen.findByText(message)).toBeInTheDocument();
});

test('the status filter is sent and kept in the address', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?q=asha');
  await userEvent.selectOptions(await screen.findByLabelText('Status'), 'Confirmed');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?q=asha&status=confirmed');
  expect(get.mock.lastCall[0]).toBe('/admin/bookings?q=asha&status=confirmed&page=1');
});
