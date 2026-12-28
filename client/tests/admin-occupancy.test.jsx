import { fireEvent, screen, within } from '@testing-library/react';
import { clerk } from './clerk-mock.jsx';
import { mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('the share of sold seats is shown by movie and cinema for the chosen dates', async () => {
  const seating = { shows: 12, seats: 1512, sold: 189 };
  const get = mockAdminApi(() => ({ total: seating, weekdays: [{ id: 7, ...seating }], times: [{ id: 'night', ...seating }], movies: [{ id: 'm1', name: 'Night Train', ...seating }, { id: 'm2', name: 'No seats', shows: 1, seats: 0, sold: 0 }], cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...seating }] }));
  open('/admin/occupancy?from=2027-01-01&to=2027-01-07');
  expect(await screen.findByText(/^189 of 1,512 seats sold in 12 showtimes/)).toBeInTheDocument();
  const movies = within(screen.getByRole('region', { name: 'By movie' }));
  expect(movies.getByRole('row', { name: 'Night Train 12 189 of 1,512 12.5%' })).toBeInTheDocument();
  expect(movies.getByRole('row', { name: 'No seats 1 0 of 0 0%' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By weekday' })).getByRole('row', { name: /^Sunday 12/ })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By time of day' })).getByRole('row', { name: /^Night, 9 pm to 5 am 12/ })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By cinema' })).getByRole('row', { name: /^Regal, Cuttack/ })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Shows until'), { target: { value: '2027-01-09' } });
  await screen.findByText(/seats sold in 12 showtimes/);
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reports/occupancy?from=2027-01-01&to=2027-01-09');
});

test('dates without showtimes are explained', async () => {
  mockAdminApi(() => ({ total: { shows: 0, seats: 0, sold: 0 }, weekdays: [], times: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  expect(await screen.findByRole('heading', { name: 'No showtimes in these dates' })).toBeInTheDocument();
});
