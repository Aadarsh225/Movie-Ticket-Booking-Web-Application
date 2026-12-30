import { fireEvent, screen, within } from '@testing-library/react';
import { saveFile } from '../src/lib/download.js';
import { indianDate } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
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

test('the seven days to come are one click away', async () => {
  const get = mockAdminApi(() => ({ total: { shows: 0, seats: 0, sold: 0 }, weekdays: [], times: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  await screen.findByRole('heading', { name: 'No showtimes in these dates' });
  const button = screen.getByRole('button', { name: 'Next 7 days' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(button);
  const [from, to] = [0, 6].map((days) => indianDate(Date.now() + days * 24 * 60 * 60 * 1000));
  expect(get.mock.lastCall[0]).toBe(`/admin/reports/occupancy?from=${from}&to=${to}`);
  expect(screen.getByRole('button', { name: 'Next 7 days' })).toHaveAttribute('aria-pressed', 'true');
});

test('films and cinemas are downloaded with the numbers of the page', async () => {
  const seating = { shows: 12, seats: 1512, sold: 189 };
  mockAdminApi(() => ({ total: seating, weekdays: [], times: [], movies: [{ id: 'm1', name: 'Night Train', ...seating }, { id: 'm2', name: 'No seats', shows: 1, seats: 0, sold: 0 }], cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...seating }] }));
  open('/admin/occupancy?from=2027-01-01&to=2027-01-07');
  fireEvent.click(await screen.findByRole('button', { name: 'Download films as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('seats-sold-films-2027-01-01-to-2027-01-07.csv', 'text/csv', '\uFEFFMovie,Showtimes,Seats sold,Seats,Share sold (%)\r\nNight Train,12,189,1512,12.5\r\nNo seats,1,0,0,0.0\r\n');
  fireEvent.click(screen.getByRole('button', { name: 'Download cinemas as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('seats-sold-cinemas-2027-01-01-to-2027-01-07.csv', 'text/csv', '\uFEFFCinema,Showtimes,Seats sold,Seats,Share sold (%)\r\n"Regal, Cuttack",12,189,1512,12.5\r\n');
});
