import { fireEvent, screen, within } from '@testing-library/react';
import { clerk } from './clerk-mock.jsx';
import { mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const sales = { revenue: 80000, bookings: 3, tickets: 4 };
const report = {
  total: sales,
  days: [{ date: '2026-03-10', ...sales }],
  movies: [{ id: 'm1', name: 'Night Train', ...sales }],
  cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...sales }],
};

test('the report shows totals by movie, cinema and day for the chosen dates', async () => {
  const get = mockAdminApi(() => report);
  open('/admin/revenue?from=2026-03-01&to=2026-03-31');
  expect(await screen.findByText('4 tickets in 3 bookings, without refunds')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By movie' })).getByRole('row', { name: 'Night Train 3 4 ₹800' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By cinema' })).getByRole('row', { name: 'Regal, Cuttack 3 4 ₹800' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By day' })).getByRole('row', { name: '10 March 2026 3 4 ₹800' })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-05' } });
  await screen.findByText('4 tickets in 3 bookings, without refunds');
  expect(get.mock.lastCall[0]).toBe('/admin/reports/revenue?from=2026-03-05&to=2026-03-31');
});

test('dates without sales are explained', async () => {
  mockAdminApi(() => ({ total: { revenue: 0, bookings: 0, tickets: 0 }, days: [], movies: [], cinemas: [] }));
  open('/admin/revenue');
  expect(await screen.findByRole('heading', { name: 'No sales in these dates' })).toBeInTheDocument();
});
