import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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
  const get = mockAdminApi(() => ({ total: seating, attendance: { sold: 0, arrived: 0 }, weekdays: [{ id: 7, ...seating }], times: [{ id: 'night', ...seating }], languages: [], formats: [], screens: [], movies: [{ id: 'm1', name: 'Night Train', ...seating }, { id: 'm2', name: 'No seats', shows: 1, seats: 0, sold: 0 }], cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...seating }] }));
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
  mockAdminApi(() => ({ total: { shows: 0, seats: 0, sold: 0 }, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], languages: [], formats: [], screens: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  expect(await screen.findByRole('heading', { name: 'No showtimes in these dates' })).toBeInTheDocument();
});

test('the seven days to come are one click away', async () => {
  const get = mockAdminApi(() => ({ total: { shows: 0, seats: 0, sold: 0 }, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], languages: [], formats: [], screens: [], movies: [], cinemas: [] }));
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
  mockAdminApi(() => ({ total: seating, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], languages: [], formats: [], screens: [], movies: [{ id: 'm1', name: 'Night Train', ...seating }, { id: 'm2', name: 'No seats', shows: 1, seats: 0, sold: 0 }], cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...seating }] }));
  open('/admin/occupancy?from=2027-01-01&to=2027-01-07');
  fireEvent.click(await screen.findByRole('button', { name: 'Download films as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('seats-sold-films-2027-01-01-to-2027-01-07.csv', 'text/csv', '\uFEFFMovie,Showtimes,Seats sold,Seats,Share sold (%)\r\nNight Train,12,189,1512,12.5\r\nNo seats,1,0,0,0.0\r\n');
  fireEvent.click(screen.getByRole('button', { name: 'Download cinemas as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('seats-sold-cinemas-2027-01-01-to-2027-01-07.csv', 'text/csv', '\uFEFFCinema,Showtimes,Seats sold,Seats,Share sold (%)\r\n"Regal, Cuttack",12,189,1512,12.5\r\n');
});

test('films can be listed with the emptiest or best sold first, also in the download, and the dates stay', async () => {
  const films = [['Full', 10, 9], ['Big', 100, 50], ['Empty', 10, 1]].map(([name, seats, sold]) => ({ id: name, name, shows: 1, seats, sold }));
  mockAdminApi(() => ({ total: { shows: 3, seats: 120, sold: 60 }, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], languages: [], formats: [], screens: [], movies: films, cinemas: [] }));
  const router = open('/admin/occupancy?from=2027-01-01&to=2027-01-07');
  const names = async () => within(await screen.findByRole('region', { name: 'By movie' })).getAllByRole('row').slice(1).map((row) => row.cells[0].textContent);
  expect(await names()).toEqual(['Full', 'Big', 'Empty']);
  fireEvent.change(screen.getByLabelText('Films, cinemas and screens'), { target: { value: 'sold' } });
  expect(await names()).toEqual(['Big', 'Full', 'Empty']);
  fireEvent.change(screen.getByLabelText('Films, cinemas and screens'), { target: { value: 'emptiest' } });
  expect(await names()).toEqual(['Empty', 'Big', 'Full']);
  expect(router.state.location.search).toBe('?from=2027-01-01&to=2027-01-07&sort=emptiest');
  fireEvent.click(screen.getByRole('button', { name: 'Download films as spreadsheet' }));
  expect(saveFile.mock.lastCall[2]).toMatch(/Empty.*\r\nBig.*\r\nFull/);
  fireEvent.click(screen.getByRole('button', { name: 'Next 7 days' }));
  expect(router.state.location.search).toMatch(/sort=emptiest$/);
});

test('formats are compared when there are several', async () => {
  const seating = { shows: 2, seats: 200, sold: 50 };
  let formats = [{ id: '2D', ...seating }, { id: 'IMAX 3D', ...seating, sold: 150 }];
  mockAdminApi(() => ({ total: seating, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], languages: [], formats, screens: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  const table = within(await screen.findByRole('region', { name: 'By format' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['2D250 of 20025%', 'IMAX 3D2150 of 20075%']);
  cleanup();
  formats = formats.slice(0, 1);
  open('/admin/occupancy');
  await screen.findByRole('region', { name: 'By movie' });
  expect(screen.queryByRole('region', { name: 'By format' })).not.toBeInTheDocument();
});

test('languages are compared by their names when there are several', async () => {
  const seating = { shows: 2, seats: 200, sold: 50 };
  let languages = [{ id: 'or', ...seating, sold: 150 }, { id: 'hi', ...seating }];
  mockAdminApi(() => ({ total: seating, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], formats: [], languages, screens: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  const table = within(await screen.findByRole('region', { name: 'By language' }));
  expect(table.getAllByRole('row').slice(1).map((row) => [row.cells[0].textContent, row.cells[3].textContent])).toEqual([['Odia', '75%'], ['Hindi', '25%']]);
  cleanup();
  languages = languages.slice(1);
  open('/admin/occupancy');
  await screen.findByRole('region', { name: 'By movie' });
  expect(screen.queryByRole('region', { name: 'By language' })).not.toBeInTheDocument();
});

test('the report says how many ticket holders came once shows are over', async () => {
  const seating = { shows: 20, seats: 2000, sold: 1300 };
  let attendance = { sold: 1200, arrived: 1050 };
  mockAdminApi(() => ({ total: seating, attendance, weekdays: [], times: [], formats: [], languages: [], screens: [], movies: [], cinemas: [] }));
  open('/admin/occupancy');
  expect(await screen.findByText('1,050 of 1,200 tickets for shows that are over were checked in, 87.5%')).toBeInTheDocument();
  cleanup();
  attendance = { sold: 0, arrived: 0 };
  open('/admin/occupancy');
  await screen.findByRole('region', { name: 'By movie' });
  expect(screen.queryByText(/were checked in/)).not.toBeInTheDocument();
});

test('screens are compared when a cinema has several, in the chosen order', async () => {
  const seating = { shows: 2, seats: 200, sold: 50 };
  const cinemas = [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...seating }];
  let screens = [{ id: 'c2', name: 'Screen 2', cinema: 'Regal', ...seating, sold: 150 }, { id: 'c1', name: 'Screen 1', cinema: 'Regal', ...seating }];
  mockAdminApi(() => ({ total: seating, attendance: { sold: 0, arrived: 0 }, weekdays: [], times: [], formats: [], languages: [], screens, movies: [], cinemas }));
  open('/admin/occupancy');
  const names = async () => within(await screen.findByRole('region', { name: 'By screen' })).getAllByRole('row').slice(1).map((row) => row.cells[0].textContent);
  expect(await names()).toEqual(['Regal, Screen 2', 'Regal, Screen 1']);
  fireEvent.change(screen.getByLabelText('Films, cinemas and screens'), { target: { value: 'emptiest' } });
  expect(await names()).toEqual(['Regal, Screen 1', 'Regal, Screen 2']);
  cleanup();
  screens = screens.slice(1);
  open('/admin/occupancy');
  await screen.findByRole('region', { name: 'By cinema' });
  expect(screen.queryByRole('region', { name: 'By screen' })).not.toBeInTheDocument();
});
