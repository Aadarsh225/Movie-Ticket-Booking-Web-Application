import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const approval = { approved: true, orderId: 'o1', paymentId: 'p1', signature: 'sig' };

// `stored` is what the server knows; `answers` replaces the answer of an address.
function setUp(answers = {}) {
  const server = { stored: booking };
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/snacks': { items: [] } })[url.pathname] ?? server.stored);
  const usual = {
    '/bookings/b1/payment': () => ({ orderId: 'o1', amount: 50050 }),
    '/demo-gateway/pay': ({ approve }) => (approve ? approval : { approved: false }),
    '/payments/verify': () => (server.stored = { ...booking, status: 'confirmed', secondsLeft: 0 }),
  };
  server.post = vi.spyOn(api, 'post').mockImplementation(async (url, body) => ({ data: await (answers[url] ?? usual[url])(body, server) }));
  return server;
}

async function openDialog() {
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Pay ₹500.50' }));
  return within(screen.getByRole('dialog', { name: 'Demo payment' }));
}

test('an approved payment is verified by the server before the booking shows as confirmed', async () => {
  const { post } = setUp();
  const dialog = await openDialog();
  expect(dialog.getByText(/No money is taken/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Approve payment' }));
  expect(await screen.findByRole('heading', { name: 'Your booking is confirmed' })).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith('/payments/verify', { orderId: 'o1', paymentId: 'p1', signature: 'sig' });
});

test('a declined payment is explained and can be tried again', async () => {
  const { post } = setUp();
  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole('button', { name: 'Decline payment' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('nothing was charged');
  expect(post).not.toHaveBeenCalledWith('/payments/verify', expect.anything());
  await userEvent.click(dialog.getByRole('button', { name: 'Approve payment' }));
  expect(await screen.findByRole('heading', { name: 'Your booking is confirmed' })).toBeInTheDocument();
});

test('a refused verification never shows a confirmed booking', async () => {
  setUp({ '/payments/verify': () => Promise.reject(httpError(400, 'INVALID_SIGNATURE', 'This payment could not be verified.')) });
  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole('button', { name: 'Approve payment' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('could not be verified');
  expect(screen.queryByRole('heading', { name: 'Your booking is confirmed' })).not.toBeInTheDocument();
});

test('a payment recorded meanwhile leads to the confirmed booking', async () => {
  setUp({
    '/bookings/b1/payment': (_, server) => {
      server.stored = { ...booking, status: 'confirmed', secondsLeft: 0 };
      return Promise.reject(httpError(409, 'ALREADY_PAID', 'This booking is already paid.'));
    },
  });
  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole('button', { name: 'Approve payment' }));
  await userEvent.click(await dialog.findByRole('button', { name: 'Show the booking' }));
  expect(await screen.findByRole('heading', { name: 'Your booking is confirmed' })).toBeInTheDocument();
});

test('a payment that came too late is shown as refunded', async () => {
  setUp({ '/payments/verify': (_, server) => (server.stored = { ...booking, status: 'cancelled', refund: 'done', secondsLeft: 0 }) });
  const dialog = await openDialog();
  await userEvent.click(dialog.getByRole('button', { name: 'Approve payment' }));
  expect(await screen.findByText('Your payment was refunded in full.')).toBeInTheDocument();
  expect(screen.getByText(/no longer available/)).toBeInTheDocument();
});
