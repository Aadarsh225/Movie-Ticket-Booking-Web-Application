import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('email choices are shown and saved, and a failure keeps them', async () => {
  mockApi(() => ({ id: 'u1', role: 'user', wantsReminders: true, wantsReviewRequests: false }));
  const patch = vi.spyOn(api, 'patch').mockRejectedValueOnce(httpError(500, 'ERROR', 'Something went wrong.'));
  open('/profile');
  const reminders = await screen.findByLabelText(/^A reminder/);
  expect(reminders).toBeChecked();
  expect(screen.getByLabelText(/^A request to rate/)).not.toBeChecked();
  await userEvent.click(reminders);
  const save = screen.getByRole('button', { name: 'Save email choices' });
  await userEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
  expect(reminders).not.toBeChecked();
  patch.mockResolvedValue({ data: {} });
  await userEvent.click(save);
  expect(patch).toHaveBeenLastCalledWith('/me', { wantsReminders: false, wantsReviewRequests: false });
  expect(await screen.findByText('Your email choices were saved.')).toBeInTheDocument();
});
