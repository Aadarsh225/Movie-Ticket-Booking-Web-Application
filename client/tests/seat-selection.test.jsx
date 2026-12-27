import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { formatPrice } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, open, seat, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const mockShow = (items) => mockApi((url) => (url.pathname.endsWith('/seats') ? { items } : show));

test('the page shows the showtime in cinema time and names every seat', async () => {
  mockShow([seat('A1'), seat('A2', { category: 'premium' }), seat('A3', { available: false })]);
  open('/shows/s1');
  expect(await screen.findByText(/Sun, 10 Jan, 6:30\spm/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'A1, Standard, ₹200' })).toBeInTheDocument();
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

test('an unavailable showtime leads to other movies', async () => {
  mockApi(() => Promise.reject(httpError(404, 'SHOW_NOT_AVAILABLE')));
  open('/shows/old');
  expect(await screen.findByRole('heading', { name: 'Showtime not available' })).toBeInTheDocument();
});

test('prices show paise only when needed', () => {
  expect(formatPrice(12345600)).toBe('₹1,23,456');
  expect(formatPrice(20050)).toBe('₹200.50');
});
