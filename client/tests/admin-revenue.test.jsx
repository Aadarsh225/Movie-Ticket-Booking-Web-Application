import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { saveFile } from '../src/lib/download.js';
import { indianDate } from '../src/lib/format.js';
import { quickDates } from '../src/lib/quick-dates.js';
import { clerk } from './clerk-mock.jsx';
import { mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const sales = { revenue: 80000, bookings: 3, tickets: 4 };
const report = {
  total: sales,
  snackItems: [],
  seatTypes: [],
  leadTimes: [],
  payTimes: [],
  formats: [],
  languages: [],
  customers: { all: 3, known: 1 },
  before: { revenue: 64000, bookings: 2, tickets: 3 },
  days: [{ date: '2026-03-10', ...sales }],
  movies: [{ id: 'm1', name: 'Night Train', ...sales }],
  cinemas: [{ id: 'k1', name: 'Regal', city: 'Cuttack', ...sales }],
};

test('the report shows totals by movie, cinema and day for the chosen dates', async () => {
  const get = mockAdminApi(() => report);
  open('/admin/revenue?from=2026-03-01&to=2026-03-31');
  expect(await screen.findByText('4 tickets in 3 bookings, without refunds')).toBeInTheDocument();
  expect(screen.getByText('New customers: 2, customers who had booked before these dates: 1')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By movie' })).getByRole('row', { name: 'Night Train 3 4 ₹800 100%' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By cinema' })).getByRole('row', { name: 'Regal, Cuttack 3 4 ₹800 100%' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'By day' })).getByRole('row', { name: '10 March 2026 3 4 ₹800 100%' })).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-05' } });
  await screen.findByText('4 tickets in 3 bookings, without refunds');
  expect(get.mock.lastCall[0]).toBe('/admin/reports/revenue?from=2026-03-05&to=2026-03-31');
});

test('dates without sales are explained', async () => {
  mockAdminApi(() => ({ total: { revenue: 0, bookings: 0, tickets: 0 }, days: [], movies: [], cinemas: [] }));
  open('/admin/revenue');
  expect(await screen.findByRole('heading', { name: 'No sales in these dates' })).toBeInTheDocument();
});

test('the days can be downloaded with the numbers of the page', async () => {
  mockAdminApi(() => ({ ...report, days: [{ date: '2026-03-10', revenue: 80050, bookings: 3, tickets: 4 }, { date: '2026-03-09', revenue: 20000, bookings: 1, tickets: 1 }] }));
  open('/admin/revenue?from=2026-03-01&to=2026-03-31');
  await userEvent.click(await screen.findByRole('button', { name: 'Download days as spreadsheet' }));
  expect(saveFile).toHaveBeenCalledWith('revenue-days-2026-03-01-to-2026-03-31.csv', 'text/csv', '\uFEFFDay,Bookings,Tickets,Revenue (INR)\r\n2026-03-10,3,4,800.50\r\n2026-03-09,1,1,200.00\r\n');
});

test('quick dates are whole months, also over the new year and in a leap year', () => {
  expect(quickDates('2027-01-05')).toEqual([['Last 7 days', '2026-12-30', '2027-01-05'], ['Last 30 days', '2026-12-07', '2027-01-05'], ['This month', '2027-01-01', '2027-01-05'], ['Last month', '2026-12-01', '2026-12-31']]);
  expect(quickDates('2028-03-31')[3]).toEqual(['Last month', '2028-02-01', '2028-02-29']);
});

test('quick dates change the report and show which one is chosen', async () => {
  const get = mockAdminApi(() => report);
  open('/admin/revenue');
  expect(await screen.findByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Last month' }));
  const [, from, to] = quickDates(indianDate(new Date()))[3];
  expect(get.mock.lastCall[0]).toBe(`/admin/reports/revenue?from=${from}&to=${to}`);
  expect(screen.getByRole('button', { name: 'Last month' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByLabelText('To')).toHaveValue(to);
});

test('the revenue is compared with as many days before', async () => {
  mockAdminApi(() => report);
  open('/admin/revenue?from=2026-02-20&to=2026-03-01');
  expect(await screen.findByText('25% more than in the 10 days before')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-01' } });
  expect(await screen.findByText('25% more than on the day before')).toBeInTheDocument();
});

test('each film shows its share of the revenue, also when nothing was earned', async () => {
  const films = (...amounts) => amounts.map((revenue, index) => ({ id: `m${index}`, name: `Film ${index}`, bookings: 1, tickets: 1, revenue }));
  const shares = async () => within(await screen.findByRole('region', { name: 'By movie' })).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').at(-1).textContent);
  mockAdminApi(() => ({ ...report, movies: films(53360, 26640, 0) }));
  open('/admin/revenue');
  expect(await shares()).toEqual(['66.7%', '33.3%', '0%']);
  cleanup();
  mockAdminApi(() => ({ ...report, total: { ...sales, revenue: 0 }, movies: films(0) }));
  open('/admin/revenue');
  expect(await shares()).toEqual(['0%']);
});

test('films and cinemas are downloaded with safe names', async () => {
  const films = ['Rain, "Rain" again', '=1+1', 'दंगल'].map((name, index) => ({ id: `m${index}`, name, bookings: 1, tickets: 2, revenue: 12345 }));
  mockAdminApi(() => ({ ...report, movies: films }));
  open('/admin/revenue?from=2026-03-01&to=2026-03-31');
  await userEvent.click(await screen.findByRole('button', { name: 'Download films as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('revenue-films-2026-03-01-to-2026-03-31.csv', 'text/csv', `\uFEFFMovie,Bookings,Tickets,Revenue (INR)\r\n"Rain, ""Rain"" again",1,2,123.45\r\n'=1+1,1,2,123.45\r\nदंगल,1,2,123.45\r\n`);
  await userEvent.click(screen.getByRole('button', { name: 'Download cinemas as spreadsheet' }));
  expect(saveFile).toHaveBeenLastCalledWith('revenue-cinemas-2026-03-01-to-2026-03-31.csv', 'text/csv', '\uFEFFCinema,Bookings,Tickets,Revenue (INR)\r\n"Regal, Cuttack",3,4,800.00\r\n');
});

test('the average of a booking and a ticket is shown for the chosen dates', async () => {
  mockAdminApi((url) => (url.searchParams.get('from') === '2026-03-01' ? report : { ...report, total: { revenue: 0, bookings: 1, tickets: 2 } }));
  open('/admin/revenue?from=2026-03-01&to=2026-03-31');
  expect(await screen.findByText('On average ₹266.67 for a booking and ₹200 for a ticket, with snacks')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-05' } });
  expect(await screen.findByText('On average ₹0 for a booking and ₹0 for a ticket, with snacks')).toBeInTheDocument();
});

test('the best day is named when there are several, and of equal ones the latest', async () => {
  const day = (date, revenue) => ({ ...sales, date, revenue });
  let days = [day('2026-03-10', 20000), day('2026-03-09', 30050), day('2026-03-02', 30050)];
  mockAdminApi(() => ({ ...report, days }));
  open('/admin/revenue');
  expect(await screen.findByText('Best day: 9 March 2026, with ₹300.50')).toBeInTheDocument();
  cleanup();
  days = [day('2026-03-10', 20000)];
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByText(/^Best day/)).not.toBeInTheDocument();
});

test('the days of each weekday are added up, from Monday to Sunday', async () => {
  const day = (date, revenue) => ({ date, bookings: 1, tickets: 2, revenue });
  // Two Tuesdays, a Sunday and a Monday.
  let days = [day('2026-03-10', 30000), day('2026-03-09', 10000), day('2026-03-08', 20000), day('2026-03-03', 20050)];
  mockAdminApi(() => ({ ...report, days, total: { ...sales, revenue: 80050 } }));
  open('/admin/revenue');
  const rows = within(await screen.findByRole('region', { name: 'By weekday' })).getAllByRole('row').slice(1);
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['Monday', '1', '2', '₹100', '12.5%'],
    ['Tuesday', '2', '4', '₹500.50', '62.5%'],
    ['Sunday', '1', '2', '₹200', '25%'],
  ]);
  cleanup();
  days = [day('2026-03-10', 30000)];
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'By weekday' })).not.toBeInTheDocument();
});

test('the report says what the snacks were worth, if there were any', async () => {
  let snacks = 42050;
  mockAdminApi(() => ({ ...report, snacks }));
  open('/admin/revenue');
  expect(await screen.findByText('Snacks worth ₹420.50 are part of it, before promo codes')).toBeInTheDocument();
  cleanup();
  snacks = 0;
  open('/admin/revenue');
  await screen.findByText('4 tickets in 3 bookings, without refunds');
  expect(screen.queryByText(/^Snacks worth/)).not.toBeInTheDocument();
});

test('refunds of these dates are named, also without any sale', async () => {
  let shown = { ...report, refunds: 1, refundedAmount: 40050 };
  mockAdminApi(() => shown);
  open('/admin/revenue');
  expect(await screen.findByText('₹400.50 went back to customers in 1 refund in these dates.')).toBeInTheDocument();
  cleanup();
  shown = { total: { revenue: 0, bookings: 0, tickets: 0 }, days: [], movies: [], cinemas: [], refunds: 2, refundedAmount: 80000 };
  open('/admin/revenue');
  expect(await screen.findByText('₹800 went back to customers in 2 refunds in these dates.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'No sales in these dates' })).toBeInTheDocument();
});

test('the seat types are compared when there are several', async () => {
  let seatTypes = [{ category: 'standard', tickets: 3, worth: 60000 }, { category: 'recliner', tickets: 1, worth: 45050 }];
  mockAdminApi(() => ({ ...report, seatTypes }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'By seat type' }));
  expect(table.getByRole('row', { name: 'Standard 3 ₹600 57.1%' })).toBeInTheDocument();
  expect(table.getByRole('row', { name: 'Recliner 1 ₹450.50 42.9%' })).toBeInTheDocument();
  cleanup();
  seatTypes = seatTypes.slice(0, 1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'By seat type' })).not.toBeInTheDocument();
});

test('the report says how early customers book, when that differs', async () => {
  let leadTimes = [{ id: 0, revenue: 20000, bookings: 1, tickets: 1 }, { id: 4, revenue: 60000, bookings: 2, tickets: 3 }];
  mockAdminApi(() => ({ ...report, leadTimes }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'How early customers book' }));
  expect(table.getByRole('row', { name: 'On the day of the show 1 1 ₹200 25%' })).toBeInTheDocument();
  expect(table.getByRole('row', { name: 'More than a week before 2 3 ₹600 75%' })).toBeInTheDocument();
  cleanup();
  leadTimes = leadTimes.slice(0, 1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'How early customers book' })).not.toBeInTheDocument();
});

test('the snacks sold in these dates are listed with their share', async () => {
  mockAdminApi(() => ({ ...report, snacks: 40000, snackItems: [{ id: 'n1', name: 'Popcorn', quantity: 2, worth: 30000 }, { id: 'n2', name: 'Cola', quantity: 1, worth: 10000 }] }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'By snack' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['Popcorn2₹30075%', 'Cola1₹10025%']);
  cleanup();
  mockAdminApi(() => report);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'By snack' })).not.toBeInTheDocument();
});

test('formats are compared by revenue when there are several', async () => {
  let formats = [{ id: '2D', revenue: 60000, bookings: 2, tickets: 3 }, { id: 'IMAX 3D', revenue: 20000, bookings: 1, tickets: 1 }];
  mockAdminApi(() => ({ ...report, formats }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'By format' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['2D23₹60075%', 'IMAX 3D11₹20025%']);
  cleanup();
  formats = formats.slice(1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'By format' })).not.toBeInTheDocument();
});

test('the cinemas of each city are added up when there are several cities', async () => {
  const cinema = (id, city, revenue, bookings, tickets) => ({ id, name: id, city, revenue, bookings, tickets });
  let cinemas = [cinema('Regal', 'Cuttack', 30000, 2, 3), cinema('Palace', 'Puri', 26000, 1, 1), cinema('Galaxy', 'Puri', 24000, 1, 2)];
  mockAdminApi(() => ({ ...report, cinemas }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'By city' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['Puri23₹50062.5%', 'Cuttack23₹30037.5%']);
  cleanup();
  cinemas = cinemas.slice(1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By cinema' });
  expect(screen.queryByRole('region', { name: 'By city' })).not.toBeInTheDocument();
});

test('languages are compared by revenue when there are several', async () => {
  let languages = [{ id: 'hi', revenue: 60000, bookings: 2, tickets: 3 }, { id: 'or', revenue: 20000, bookings: 1, tickets: 1 }];
  mockAdminApi(() => ({ ...report, languages }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'By language' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['Hindi23₹60075%', 'Odia11₹20025%']);
  cleanup();
  languages = languages.slice(1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'By language' })).not.toBeInTheDocument();
});

test('staff see at what time of day customers pay, when it differs', async () => {
  let payTimes = [{ id: 'morning', revenue: 20000, bookings: 1, tickets: 1 }, { id: 'night', revenue: 60000, bookings: 2, tickets: 3 }];
  mockAdminApi(() => ({ ...report, payTimes }));
  open('/admin/revenue');
  const table = within(await screen.findByRole('region', { name: 'When customers pay' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.cells[0].textContent)).toEqual(['Morning, 5 am to noon', 'Night, 9 pm to 5 am']);
  cleanup();
  payTimes = payTimes.slice(1);
  open('/admin/revenue');
  await screen.findByRole('region', { name: 'By day' });
  expect(screen.queryByRole('region', { name: 'When customers pay' })).not.toBeInTheDocument();
});

test('the average of a day counts days without sales, and is left out for a single day', async () => {
  mockAdminApi(() => report);
  open('/admin/revenue?from=2026-03-09&to=2026-03-12');
  expect(await screen.findByText('On average ₹200 a day, with 3 days without sales')).toBeInTheDocument();
  cleanup();
  open('/admin/revenue?from=2026-03-10&to=2026-03-10');
  await screen.findByText('4 tickets in 3 bookings, without refunds');
  expect(screen.queryByText(/a day/)).not.toBeInTheDocument();
});
