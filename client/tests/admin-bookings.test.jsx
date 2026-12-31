import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { adminShow, booking, httpError, mockAdminApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const user = { name: 'Asha Rao', email: 'asha@example.com' };
const paid = { ...booking, user, status: 'confirmed', reference: 'PAID2345' };
const list = [paid, { ...booking, user, id: 'b2', reference: 'WAIT2345' }, { ...booking, user, id: 'b3', reference: 'OLD23456', status: 'expired' }, { ...booking, user, id: 'b4', reference: 'OWED2345', status: 'cancelled', refund: 'due' }];

test('each booking offers only what is possible for it', async () => {
  mockAdminApi(() => page(list));
  open('/admin/bookings');
  await screen.findByRole('region', { name: 'Bookings' });
  const actions = within(screen.getByRole('region', { name: 'Bookings' })).getAllByRole('button');
  expect(actions.map((button) => button.getAttribute('aria-label'))).toEqual(['Check in: PAID2345', 'Cancel and refund: PAID2345', 'Cancel: WAIT2345', 'Retry refund: OWED2345']);
});

test.each([
  ['done', 'PAID2345 was cancelled and refunded.'],
  ['due', /the refund did not go through/],
])('after confirming, a refund that is %s is reported', async (refund, message) => {
  mockAdminApi(() => page(list));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...paid, status: 'cancelled', refund } });
  open('/admin/bookings');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel and refund: PAID2345' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel this booking?' }));
  expect(dialog.getByText(/₹500.50 will be returned to Asha Rao/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel and refund' }));
  expect(post).toHaveBeenCalledWith('/admin/bookings/b1/cancel');
  expect(await screen.findByText(message)).toBeInTheDocument();
});

test('checking in reports the seats, and a used ticket is refused in its row', async () => {
  mockAdminApi(() => page(list));
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(409, 'ALREADY_CHECKED_IN', 'This ticket has already been used.'));
  open('/admin/bookings?q=PAID2345');
  await userEvent.click(await screen.findByRole('button', { name: 'Check in: PAID2345' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already been used');
  post.mockResolvedValue({ data: { ...paid, checkedInAt: '2027-01-10T12:30:00Z' } });
  await userEvent.click(screen.getByRole('button', { name: 'Check in: PAID2345' }));
  expect(post).toHaveBeenLastCalledWith('/admin/bookings/b1/check-in');
  expect(await screen.findByText('PAID2345 is checked in: 2 seats.')).toBeInTheDocument();
});

test('the status filter is sent and kept in the address', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?q=asha');
  await userEvent.selectOptions(await screen.findByLabelText('Status'), 'Confirmed');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?q=asha&status=confirmed');
  expect(get.mock.lastCall[0]).toBe('/admin/bookings?q=asha&status=confirmed&page=1');
});

test('the download follows the filters, and a refusal is explained', async () => {
  let answer = 'Reference\r\nPAID2345\r\n';
  const get = mockAdminApi((url) => {
    if (!url.pathname.endsWith('/export')) return page(list);
    if (typeof answer !== 'string') throw answer;
    return answer;
  });
  open('/admin/bookings?status=confirmed&page=2');
  const button = await screen.findByRole('button', { name: 'Download as spreadsheet' });
  await userEvent.click(button);
  expect(get).toHaveBeenCalledWith('/admin/bookings/export?status=confirmed');
  expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^bookings-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFReference\r\nPAID2345\r\n');
  answer = httpError(422, 'TOO_MANY_ROWS', 'This list has more than 10,000 bookings.');
  await userEvent.click(button);
  expect(await screen.findByText('This list has more than 10,000 bookings.')).toBeInTheDocument();
  expect(saveFile).toHaveBeenCalledTimes(1);
});

test('staff see which seats are wheelchair spaces', async () => {
  mockAdminApi(() => page([{ ...paid, seats: [{ ...booking.seats[0], wheelchair: true }, booking.seats[1]] }]));
  open('/admin/bookings');
  expect(await screen.findByText('A10 (wheelchair space), A2')).toBeInTheDocument();
});

test('the bookings of one showtime are named, keep their filter and lead back to all', async () => {
  const get = mockAdminApi((url) => (url.pathname.startsWith('/admin/shows/') ? adminShow : page(list)));
  const router = open('/admin/bookings?showId=s1');
  expect(await screen.findByText(/Sun, 10 Jan, 6:30\spm, Regal, Screen 1: 23 of 126 seats sold/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Status'), 'Confirmed');
  expect(router.state.location.search).toBe('?status=confirmed&showId=s1');
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings?status=confirmed&showId=s1&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Show all bookings' }));
  expect(router.state.location.search).toBe('?status=confirmed');
});

test('staff see why a customer cancelled', async () => {
  mockAdminApi(() => page([{ ...paid, status: 'cancelled', refund: 'done', cancelReason: 'Ill today' }]));
  open('/admin/bookings');
  expect(await screen.findByText('Reason: Ill today')).toBeInTheDocument();
});

test('refunds that have not gone through can be listed from the overview', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?refund=due');
  const field = await screen.findByLabelText('Only refunds that have not gone through');
  expect(field).toBeChecked();
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings?refund=due&page=1');
  await userEvent.click(field);
  expect(router.state.location.search).toBe('');
});

test('the door list of a showtime names every seat and can be printed', async () => {
  const seats = [{ id: 's1', label: 'A1', wheelchair: true, customer: 'Asha Rao', reference: 'PAID2345', checkedInAt: null }, { id: 's2', label: 'A2', wheelchair: false, customer: 'Ravi Das', reference: 'PAID6789', checkedInAt: '2027-01-10T13:00:00Z' }];
  mockAdminApi((url) => (url.pathname.endsWith('/door') ? { show: adminShow, snacks: [], items: seats } : url.pathname.startsWith('/admin/shows/') ? adminShow : page([])));
  window.print = vi.fn();
  open('/admin/bookings?showId=s1');
  await userEvent.click(await screen.findByRole('link', { name: 'Door list' }));
  const table = within(await screen.findByRole('region', { name: 'Door list' }));
  expect(table.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['A1 (wheelchair space)Asha RaoPAID2345Not yetCheck in', expect.stringMatching(/^A2Ravi DasPAID67896:30\spm$/)]);
  await userEvent.click(screen.getByRole('button', { name: 'Print list' }));
  expect(window.print).toHaveBeenCalledOnce();
});

test('the door list can show only the seats that are not checked in', async () => {
  const arrived = { id: 's1', label: 'A1', wheelchair: false, customer: 'Asha Rao', reference: 'PAID2345', checkedInAt: '2027-01-10T13:00:00Z' };
  let items = [arrived, { ...arrived, id: 's2', label: 'B7', customer: 'Ravi Das', checkedInAt: null }];
  mockAdminApi(() => ({ show: adminShow, snacks: [], items }));
  open('/admin/shows/s1/door');
  expect(await screen.findByText('1 of 2 sold seats checked in')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Only seats not checked in yet'));
  expect(screen.getByText('Ravi Das')).toBeInTheDocument();
  expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument();
  cleanup();
  items = [arrived];
  open('/admin/shows/s1/door');
  await userEvent.click(await screen.findByLabelText('Only seats not checked in yet'));
  expect(screen.getByText('Everyone has arrived.')).toBeInTheDocument();
});

test('bookings are narrowed to the day of the show, also in the download', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?status=confirmed&page=3');
  fireEvent.change(await screen.findByLabelText('Day of the show'), { target: { value: '2027-01-10' } });
  expect(router.state.location.search).toBe('?status=confirmed&date=2027-01-10');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings?status=confirmed&date=2027-01-10&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings/export?status=confirmed&date=2027-01-10');
});

test('staff list the snacks still to hand over, together with the day', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?date=2027-01-10');
  await userEvent.click(await screen.findByLabelText('Only snacks still to hand over'));
  expect(router.state.location.search).toBe('?date=2027-01-10&snacks=waiting');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings?date=2027-01-10&snacks=waiting&page=1');
});

test('the door list is searched by seat, name and reference while typing', async () => {
  const arrived = { id: 's1', label: 'A1', wheelchair: false, customer: 'Asha Rao', reference: 'PAID2345', checkedInAt: '2027-01-10T13:00:00Z' };
  mockAdminApi(() => ({ show: adminShow, snacks: [], items: [arrived, { ...arrived, id: 's2', label: 'B7', customer: 'Ravi Das', reference: 'WAIT6789', checkedInAt: null }] }));
  open('/admin/shows/s1/door');
  const field = await screen.findByLabelText('Seat, name or reference');
  for (const text of ['b7', ' ravi ', 'wait67']) {
    await userEvent.clear(field);
    await userEvent.type(field, text);
    expect(screen.getByText('Ravi Das')).toBeInTheDocument();
    expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument();
  }
  await userEvent.clear(field);
  await userEvent.type(field, 'asha');
  expect(screen.getByText('Asha Rao')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Only seats not checked in yet'));
  expect(screen.getByText('No seat matches.')).toBeInTheDocument();
  expect(screen.getByText('1 of 2 sold seats checked in')).toBeInTheDocument();
});

test('staff list the bookings with a reason for cancelling, also in the download', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings');
  await userEvent.click(await screen.findByLabelText('Only with a reason for cancelling'));
  expect(router.state.location.search).toBe('?reason=given');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining(['/admin/bookings?reason=given&page=1', '/admin/bookings/export?reason=given']));
});

test('the door list renews itself, and keeps the search and the choice', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const seat = (label, customer) => ({ id: label, label, wheelchair: false, customer, reference: `REF${label}`, checkedInAt: null });
  let items = [seat('A1', 'Asha Rao'), seat('A2', 'Asha Sen'), seat('A3', 'Ravi Das')];
  mockAdminApi(() => ({ show: adminShow, snacks: [], items }));
  open('/admin/shows/s1/door');
  expect(await screen.findByText('0 of 3 sold seats checked in')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Seat, name or reference'), { target: { value: 'asha' } });
  fireEvent.click(screen.getByLabelText('Only seats not checked in yet'));
  items = [{ ...items[0], checkedInAt: '2027-01-10T13:00:00Z' }, items[1], items[2]];
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText('1 of 3 sold seats checked in')).toBeInTheDocument();
  const names = screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[1].textContent);
  expect(names).toEqual(['Asha Sen']);
  vi.useRealTimers();
});

test('the door list says which snacks to prepare, and nothing without any', async () => {
  let snacks = [{ name: 'Popcorn', quantity: 3 }, { name: 'Cola', quantity: 1 }];
  mockAdminApi(() => ({ show: adminShow, items: [], snacks }));
  open('/admin/shows/s1/door');
  const list = within(await screen.findByRole('region', { name: 'Snacks to prepare' }));
  expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['3 × Popcorn', '1 × Cola']);
  cleanup();
  snacks = [];
  open('/admin/shows/s1/door');
  await screen.findByText('No seats are sold yet.');
  expect(screen.queryByText('Snacks to prepare')).not.toBeInTheDocument();
});

test('the list of bookings begins with their number and what was paid', async () => {
  let answer = { ...page([{ ...booking, user: { name: 'Asha', email: 'asha@example.com' } }], 3), total: 52, paid: 1240050 };
  mockAdminApi(() => answer);
  open('/admin/bookings');
  expect(await screen.findByText('52 bookings, ₹12,400.50 paid')).toBeInTheDocument();
  cleanup();
  answer = { ...answer, total: 1, paid: 0 };
  open('/admin/bookings');
  expect(await screen.findByText('1 booking')).toBeInTheDocument();
});

test('a check-in is undone with one click', async () => {
  mockAdminApi(() => page([{ ...paid, checkedInAt: '2027-01-10T12:30:00Z' }]));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: paid });
  open('/admin/bookings');
  await userEvent.click(await screen.findByRole('button', { name: 'Undo check-in: PAID2345' }));
  expect(post).toHaveBeenCalledWith('/admin/bookings/b1/undo-check-in');
  expect(await screen.findByText('PAID2345 is no longer checked in.')).toBeInTheDocument();
});

test('a ticket is checked in from the door list, which keeps the search, and a refusal is explained', async () => {
  const waiting = (label, bookingId, customer) => ({ id: label, bookingId, label, wheelchair: false, customer, reference: `REF${bookingId}`, checkedInAt: null });
  mockAdminApi(() => ({ show: adminShow, snacks: [], items: [waiting('A1', 'b1', 'Asha Rao'), waiting('A2', 'b1', 'Asha Rao'), waiting('A3', 'b2', 'Asha Sen'), waiting('A4', 'b3', 'Ravi Das')] }));
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { id: 'b1', reference: 'REFb1', seats: [{}, {}], checkedInAt: '2027-01-10T13:00:00Z' } });
  open('/admin/shows/s1/door');
  await userEvent.type(await screen.findByLabelText('Seat, name or reference'), 'asha');
  await userEvent.click(screen.getAllByRole('button', { name: 'Check in: REFb1' })[0]);
  expect(post).toHaveBeenCalledWith('/admin/bookings/b1/check-in');
  expect(await screen.findByText('REFb1 is checked in: 2 seats.')).toBeInTheDocument();
  expect(screen.getByText('2 of 4 sold seats checked in')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Check in: REFb1' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Seat, name or reference')).toHaveValue('asha');
  expect(screen.queryByText('Ravi Das')).not.toBeInTheDocument();
  post.mockRejectedValueOnce(httpError(409, 'ALREADY_CHECKED_IN', 'This ticket has already been used.'));
  await userEvent.click(screen.getByRole('button', { name: 'Check in: REFb2' }));
  expect(await screen.findByText('This ticket has already been used.')).toBeInTheDocument();
  expect(screen.getByText('2 of 4 sold seats checked in')).toBeInTheDocument();
});

test('bookings are narrowed to one cinema, also in the download', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [{ id: 'k1', name: 'Regal', city: 'Cuttack' }] } : page([])));
  const router = open('/admin/bookings?status=confirmed');
  await screen.findByRole('option', { name: 'Regal, Cuttack' });
  await userEvent.selectOptions(screen.getByLabelText('Cinema'), 'Regal, Cuttack');
  expect(router.state.location.search).toBe('?status=confirmed&cinemaId=k1');
  expect(await screen.findByText('No booking matches these filters.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining(['/admin/bookings?status=confirmed&cinemaId=k1&page=1', '/admin/bookings/export?status=confirmed&cinemaId=k1']));
});

test('the door list is downloaded with only the seats that are listed', async () => {
  saveFile.mockClear();
  const seats = [{ id: 's1', label: 'A1', wheelchair: true, customer: '=Asha', reference: 'PAID2345', checkedInAt: null }, { id: 's2', label: 'A2', wheelchair: false, customer: 'Ravi Das', reference: 'PAID6789', checkedInAt: '2027-01-10T13:00:00Z' }];
  mockAdminApi(() => ({ show: { ...adminShow, startsAt: '2027-01-10T13:30:00Z' }, snacks: [], items: seats }));
  open('/admin/shows/s1/door');
  const button = await screen.findByRole('button', { name: 'Download as spreadsheet' });
  await userEvent.click(button);
  const header = '\uFEFFSeat,Customer,Reference,Checked in at\r\n';
  expect(saveFile).toHaveBeenLastCalledWith('door-list-2027-01-10-1900.csv', 'text/csv', `${header}A1 (wheelchair space),'=Asha,PAID2345,\r\nA2,Ravi Das,PAID6789,2027-01-10 18:30\r\n`);
  await userEvent.click(screen.getByLabelText('Only seats not checked in yet'));
  await userEvent.click(button);
  expect(saveFile.mock.lastCall[2]).not.toContain('Ravi');
  await userEvent.type(screen.getByLabelText('Seat, name or reference'), 'nobody');
  expect(button).not.toBeInTheDocument();
});

test('the door list says which wheelchair spaces are booked', async () => {
  const seat = (label, wheelchair) => ({ id: label, label, wheelchair, customer: 'Asha Rao', reference: 'PAID2345', checkedInAt: null });
  let items = [seat('A1', true), seat('A2', false), seat('F9', true)];
  mockAdminApi(() => ({ show: adminShow, snacks: [], items }));
  open('/admin/shows/s1/door');
  expect(await screen.findByText('2 wheelchair spaces are booked: A1, F9')).toBeInTheDocument();
  cleanup();
  items = items.slice(1, 2);
  open('/admin/shows/s1/door');
  await screen.findByText('0 of 1 sold seats checked in');
  expect(screen.queryByText(/booked:/)).not.toBeInTheDocument();
});
test('bookings can begin with the highest total, also in the download', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/bookings?status=confirmed');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Highest total first');
  expect(router.state.location.search).toBe('?status=confirmed&sort=total');
  await screen.findByText('No booking matches these filters.');
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining(['/admin/bookings?status=confirmed&sort=total&page=1', '/admin/bookings/export?status=confirmed&sort=total']));
});
test('the door list can be in the order of the names, also in the download', async () => {
  const seat = (label, customer) => ({ id: label, label, wheelchair: false, customer, reference: `REF${label}`, checkedInAt: null });
  mockAdminApi(() => ({ show: adminShow, snacks: [], items: [seat('A1', 'Ravi Das'), seat('A2', 'asha rao'), seat('A3', 'Meera'), seat('A4', 'asha rao')] }));
  open('/admin/shows/s1/door');
  const seats = () => within(screen.getByRole('region', { name: 'Door list' })).getAllByRole('row').slice(1).map((row) => row.cells[0].textContent);
  await userEvent.click(await screen.findByLabelText('In order of the names'));
  expect(seats()).toEqual(['A2', 'A4', 'A3', 'A1']);
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  expect(saveFile.mock.lastCall[2].split('\r\n').slice(1, 5).map((row) => row.split(',')[0])).toEqual(['A2', 'A4', 'A3', 'A1']);
  await userEvent.click(screen.getByLabelText('In order of the names'));
  expect(seats()).toEqual(['A1', 'A2', 'A3', 'A4']);
});
test('the bookings for the shows of today and tomorrow in India are one click away', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2027-01-10T20:00:00Z') });
  mockAdminApi(() => page([]));
  const router = open('/admin/bookings?status=confirmed&page=3');
  await userEvent.click(await screen.findByRole('button', { name: 'Shows today' }));
  expect(router.state.location.search).toBe('?status=confirmed&date=2027-01-11');
  await userEvent.click(screen.getByRole('button', { name: 'Shows tomorrow' }));
  expect(router.state.location.search).toBe('?status=confirmed&date=2027-01-12');
  expect(screen.getByRole('button', { name: 'Shows tomorrow' })).toHaveAttribute('aria-pressed', 'true');
  vi.useRealTimers();
});
test('the customer of a booking is one click away', async () => {
  mockAdminApi(() => page([{ ...paid, user: { ...user, id: 'u7' } }]));
  open('/admin/bookings');
  expect(await screen.findByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/admin/users/u7');
});
