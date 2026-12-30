import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { bestSeats } from '../src/components/seats/best-seats.js';
import { clerk } from './clerk-mock.jsx';
import { mockApi, open, seat, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

// Four rows of seats 1 to 4 and 6 to 9; 5 is the aisle.
const hall = (taken = []) => ['A', 'B', 'C', 'D'].flatMap((row) => [1, 2, 3, 4, 6, 7, 8, 9].map((number) => seat(`${row}${number}`, { available: !taken.includes(`${row}${number}`) })));
const find = (seats, count, category = 'standard') => bestSeats(seats, category, count)?.map((found) => found.id) ?? null;

test('picks the free block closest to the middle, two thirds back', () => {
  expect(find(hall(), 2)).toEqual(['C3', 'C4']);
  expect(find(hall(['C4']), 2)).toEqual(['C6', 'C7']);
  expect(find(hall(), 4)).toEqual(['C1', 'C2', 'C3', 'C4']);
});

test('never crosses an aisle, a taken seat, a row or a seat type', () => {
  expect(find(hall(), 5)).toBeNull();
  const everySecond = hall().map((one) => ({ ...one, available: one.number % 2 === 0 }));
  expect(find(everySecond, 2)).toBeNull();
  expect(find([seat('A1'), seat('A2', { category: 'premium' }), seat('A3')], 2)).toBeNull();
  expect(find([seat('A1'), seat('B2')], 2)).toBeNull();
  expect(find([seat('A2', { category: 'premium' })], 1, 'premium')).toEqual(['A2']);
});

test('the choice replaces earlier seats, and a full hall is explained', async () => {
  mockApi((url) => (url.pathname.endsWith('/seats') ? { items: hall() } : show));
  open('/shows/s1');
  await userEvent.click(await screen.findByRole('button', { name: /^A1,/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Choose best seats' }));
  const chosen = () => screen.getAllByRole('button', { pressed: true }).map((button) => button.getAttribute('aria-label').split(',')[0]);
  expect(chosen()).toEqual(['C3', 'C4']);
  await userEvent.selectOptions(screen.getByLabelText('Seats together'), '5');
  await userEvent.click(screen.getByRole('button', { name: 'Choose best seats' }));
  expect(await screen.findByText(/no 5 free seats together/i)).toBeInTheDocument();
  expect(chosen()).toEqual(['C3', 'C4']);
});

test('the number of seats together is remembered, but not a wrong one', async () => {
  mockApi((url) => (url.pathname.endsWith('/seats') ? { items: hall() } : show));
  open('/shows/s1');
  expect(await screen.findByLabelText('Seats together')).toHaveValue('2');
  await userEvent.selectOptions(screen.getByLabelText('Seats together'), '4');
  await userEvent.click(screen.getByRole('button', { name: 'Choose best seats' }));
  cleanup();
  open('/shows/s1');
  expect(await screen.findByLabelText('Seats together')).toHaveValue('4');
  cleanup();
  localStorage.setItem('seats-together', '99');
  open('/shows/s1');
  expect(await screen.findByLabelText('Seats together')).toHaveValue('2');
});
