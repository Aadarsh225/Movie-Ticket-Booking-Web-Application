import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const message = { id: 'q1', text: 'Is there <b>parking</b>?', answer: null, answeredAt: null, createdAt: '2027-01-10T20:00:00Z' };

test('a customer writes about a booking, and a failure keeps the text', async () => {
  let sent = [];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? page(sent));
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(409, 'TOO_MANY_MESSAGES', 'Please wait for a reply first.'));
  open('/help?booking=ABCD2345');
  expect(await screen.findByText('You have not sent any messages yet.')).toBeInTheDocument();
  const field = screen.getByLabelText('Your message');
  await userEvent.type(field, 'Where do I park?');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByText('Please wait for a reply first.')).toBeInTheDocument();
  expect(field).toHaveValue('Booking ABCD2345: Where do I park?');

  post.mockImplementation(async () => {
    sent = [message, { ...message, id: 'q0', text: 'Older', answer: 'Yes', answeredAt: '2027-01-11T20:00:00Z' }];
    return { data: message };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(post).toHaveBeenLastCalledWith('/messages', { text: 'Booking ABCD2345: Where do I park?' });
  expect(await screen.findByText('Is there <b>parking</b>?')).toBeInTheDocument();
  expect(field).toHaveValue('');
  expect(screen.getByText('Answered on 12 January 2027')).toBeInTheDocument();
  expect(screen.getAllByText('Waiting for an answer')).toHaveLength(1);
});

test('staff see what is waiting and answer it', async () => {
  const from = { ...message, user: { name: 'Asha Rao', email: 'asha@example.com' } };
  let list = { ...page([from]), waiting: 1 };
  mockAdminApi(() => list);
  const put = vi.spyOn(api, 'put').mockImplementation(async () => {
    list = { ...page([{ ...from, answer: 'Yes, behind the cinema.' }]), waiting: 0 };
    return { data: list.items[0] };
  });
  open('/admin/messages');
  expect(await screen.findByText('1 waiting for an answer')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Answer Asha Rao' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Answer Asha Rao' }));
  await userEvent.type(dialog.getByLabelText('Answer'), 'Yes, behind the cinema.');
  await userEvent.click(dialog.getByRole('button', { name: 'Send answer' }));
  expect(put).toHaveBeenCalledWith('/admin/messages/q1/answer', { text: 'Yes, behind the cinema.' });
  expect(await screen.findByText('Every message is answered.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Answer Asha Rao' })).not.toBeInTheDocument();
});
