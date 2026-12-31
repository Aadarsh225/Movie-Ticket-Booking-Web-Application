import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addRow, layoutOf, layoutProblem, newLayout, nextRowName, removeRow, setWidth, toggleColumn, toggleSeat } from '../src/components/admin/layout.js';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { facilities } from '../src/lib/facilities.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const numbersOf = (layout) => layout.rows.map((row) => `${row.row}:${row.numbers.join(' ')}`);

describe('layout changes', () => {
  test('row names continue after Z', () => {
    expect([undefined, 'A', 'Z', 'AA', 'AZ'].map(nextRowName)).toEqual(['A', 'B', 'AA', 'AB', 'BA']);
  });

  test('columns and seats switch between aisle and seat, in number order', () => {
    let layout = toggleColumn(newLayout(2, 4), 2);
    expect(numbersOf(layout)).toEqual(['A:1 3 4', 'B:1 3 4']);
    layout = toggleSeat(layout, 'A', 2);
    expect(numbersOf(layout)).toEqual(['A:1 2 3 4', 'B:1 3 4']);
    // A column with any seat left becomes an aisle first.
    layout = toggleColumn(layout, 2);
    expect(numbersOf(toggleColumn(layout, 2))).toEqual(['A:1 2 3 4', 'B:1 2 3 4']);
  });

  test('width changes keep aisles, and new rows copy the last one', () => {
    const layout = toggleColumn(newLayout(1, 3), 2);
    expect(numbersOf(setWidth(layout, 5))).toEqual(['A:1 3 4 5']);
    expect(numbersOf(setWidth(layout, 1))).toEqual(['A:1']);
    expect(numbersOf(addRow(layout))).toEqual(['A:1 3', 'B:1 3']);
  });

  test('saved seats become the same layout again, and empty rows are reported', () => {
    const seats = [
      { row: 'A', number: 1, category: 'standard' },
      { row: 'A', number: 4, category: 'standard' },
      { row: 'C', number: 2, category: 'recliner' },
    ];
    const layout = layoutOf(seats);
    expect(layout).toEqual({ width: 4, rows: [{ row: 'A', category: 'standard', numbers: [1, 4] }, { row: 'C', category: 'recliner', numbers: [2] }] });
    expect(layoutProblem(layout)).toBeNull();
    expect(layoutProblem(toggleSeat(layout, 'C', 2))).toMatch('Row C has no seats');
    expect(layoutProblem(removeRow(removeRow(layout, 'A'), 'C'))).toMatch('at least one row');
  });
});

const cinema = { id: 'k1', name: 'Regal', city: 'Cuttack', address: '2 River Road', facilities: ['parking', 'lift'], isActive: true, screens: [{ id: 'c1', name: 'Screen 1', isActive: false, seatCount: 126 }, { id: 'c2', name: 'Studio', isActive: true, seatCount: 1 }] };
const saved = {
  id: 'c1',
  name: 'Screen 1',
  isActive: true,
  layoutLocked: false,
  affected: [],
  cinema,
  seats: [1, 2, 4].map((number) => ({ id: `s${number}`, row: 'A', number, category: 'standard' })),
};
const mockCinemas = (screenData = saved) =>
  mockAdminApi((url) => {
    if (url.pathname === '/admin/cinemas') return { items: [cinema] };
    return url.pathname.startsWith('/admin/screens') ? screenData : cinema;
  });

test('cinemas are listed with their screens, and one can be edited', async () => {
  mockCinemas();
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ...cinema, name: 'Regal East' } });
  open('/admin/cinemas');
  expect(await screen.findByRole('link', { name: 'Screen 1 126 seats closed' })).toHaveAttribute('href', '/admin/screens/c1');
  expect(screen.getByRole('link', { name: 'Studio 1 seat' })).toBeInTheDocument();
  expect(screen.getByText('2 screens, 127 seats')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Edit Regal' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit cinema' }));
  fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'Regal East' } });
  fireEvent.change(dialog.getByLabelText('Phone number'), { target: { value: '+91 674 123 4567' } });
  fireEvent.change(dialog.getByLabelText('Message for visitors'), { target: { value: 'The lift is broken' } });
  await userEvent.click(dialog.getByLabelText('Open for booking'));
  await userEvent.click(dialog.getByLabelText('Parking'));
  await userEvent.click(dialog.getByLabelText('Hearing loop'));
  await userEvent.click(dialog.getByRole('button', { name: 'Save cinema' }));
  expect(patch).toHaveBeenCalledWith('/admin/cinemas/k1', { name: 'Regal East', city: 'Cuttack', address: '2 River Road', facilities: ['lift', 'hearing_loop'], phone: '+91 674 123 4567', notice: 'The lift is broken', isActive: false });
  expect(await screen.findByText('Regal East was saved.')).toBeInTheDocument();
});

test('a new screen is sent with the drawn layout', async () => {
  mockCinemas();
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...saved, name: 'Gold' } });
  const router = open('/admin/cinemas/k1/screens/new');
  fireEvent.change(await screen.findByLabelText('Screen name'), { target: { value: 'Gold' } });
  fireEvent.change(screen.getByLabelText('Seats across'), { target: { value: '3' } });
  for (const row of 'CDEFGH') fireEvent.click(screen.getByRole('button', { name: `Remove row ${row}` }));
  fireEvent.click(screen.getByRole('button', { name: /^Column 2:/ }));
  fireEvent.click(screen.getByRole('button', { name: 'B2' }));
  fireEvent.change(screen.getByLabelText('Seat type in row B'), { target: { value: 'recliner' } });
  expect(screen.getByText('5 seats')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save screen' }));
  expect(post).toHaveBeenCalledWith('/admin/screens', {
    cinemaId: 'k1',
    name: 'Gold',
    rows: [
      { row: 'A', category: 'standard', numbers: [1, 3] },
      { row: 'B', category: 'recliner', numbers: [1, 2, 3] },
    ],
  });
  await waitFor(() => expect(router.state.location.pathname).toBe('/admin/cinemas'));
});

test('arrow keys move through the seats, and an empty row cannot be saved', async () => {
  mockCinemas();
  open('/admin/screens/c1');
  (await screen.findByRole('button', { name: 'A1' })).focus();
  await userEvent.keyboard(' {ArrowRight} ');
  expect(screen.getByRole('button', { name: 'A2' })).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}{ArrowRight} ');
  expect(screen.getByRole('alert')).toHaveTextContent('Row A has no seats');
  expect(screen.getByRole('button', { name: 'Save layout' })).toBeDisabled();
});

test('a layout that was locked meanwhile is explained', async () => {
  mockCinemas();
  vi.spyOn(api, 'put').mockRejectedValue(httpError(409, 'LAYOUT_LOCKED', 'This screen already has showtimes.'));
  open('/admin/screens/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Save layout' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This screen already has showtimes.');
  expect(screen.getByRole('button', { name: 'Show the saved layout' })).toBeInTheDocument();
});

test('a screen with showtimes shows its seats without editing', async () => {
  mockCinemas({ ...saved, layoutLocked: true });
  open('/admin/screens/c1');
  expect(await screen.findByRole('row', { name: 'A Standard 3 1, 2, 4' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save layout' })).not.toBeInTheDocument();
});

test('broken seats are taken out of order, and tickets already sold for them are listed', async () => {
  const seats = saved.seats.map((seat) => ({ ...seat, outOfOrder: seat.number === 1 }));
  mockCinemas({ ...saved, layoutLocked: true, seats });
  const affected = [{ seat: 'A4', reference: 'ABCD2345', movieTitle: 'Night Train', startsAt: '2027-01-10T13:00:00.000Z' }];
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...saved, affected } });
  open('/admin/screens/c1');
  expect(await screen.findByText('Out of order: A1')).toBeInTheDocument();
  const part = within(screen.getByRole('region', { name: 'Seats out of order' }));
  await userEvent.click(part.getByRole('button', { name: 'A1, Standard' }));
  expect(screen.getByText('Every seat can be used.')).toBeInTheDocument();
  await userEvent.click(part.getByRole('button', { name: 'A4, Standard' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save seats' }));
  expect(put).toHaveBeenCalledWith('/admin/screens/c1/out-of-order', { seatIds: ['s4'] });
  expect(await screen.findByRole('link', { name: 'booking ABCD2345' })).toHaveAttribute('href', '/admin/bookings?q=ABCD2345');
});

test('wheelchair spaces are marked apart from broken seats', async () => {
  mockCinemas({ ...saved, layoutLocked: true, seats: saved.seats.map((seat) => ({ ...seat, wheelchair: seat.number === 1, outOfOrder: seat.number === 2 })) });
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: saved });
  open('/admin/screens/c1');
  const part = within(await screen.findByRole('region', { name: 'Wheelchair spaces' }));
  expect(part.getByText('Wheelchair spaces: A1')).toBeInTheDocument();
  await userEvent.click(part.getByRole('button', { name: 'A4, Standard' }));
  await userEvent.click(part.getByRole('button', { name: 'Save wheelchair spaces' }));
  expect(put).toHaveBeenCalledWith('/admin/screens/c1/wheelchair', { seatIds: ['s1', 's4'] });
  expect(screen.getByText('Out of order: A2')).toBeInTheDocument();
});

test('a screen is copied with its seats, also when it has showtimes', async () => {
  mockCinemas({ ...saved, layoutLocked: true });
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...saved, name: 'Screen 2' } });
  const router = open('/admin/screens/c1');
  await userEvent.click(await screen.findByRole('link', { name: 'Copy screen' }));
  expect(await screen.findByText(/^These are the seats of Screen 1\./)).toBeInTheDocument();
  expect(router.state.location.pathname + router.state.location.search).toBe('/admin/cinemas/k1/screens/new?from=c1');
  fireEvent.change(screen.getByLabelText('Screen name'), { target: { value: 'Screen 2' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save screen' }));
  expect(post).toHaveBeenCalledWith('/admin/screens', { cinemaId: 'k1', name: 'Screen 2', rows: [{ row: 'A', category: 'standard', numbers: [1, 2, 4] }] });
});

test('each cinema says until when showtimes are planned, and an open one warns without any', async () => {
  const cinema = { id: 'k1', name: 'Regal', city: 'Puri', address: '1 Main Road', facilities: [], screens: [], isActive: true, lastShowAt: '2027-01-03T19:00:00Z' };
  mockAdminApi(() => ({ items: [cinema, { ...cinema, id: 'k2', name: 'Palace', lastShowAt: null }, { ...cinema, id: 'k3', name: 'Closed', isActive: false, lastShowAt: null }] }));
  open('/admin/cinemas');
  // Past midnight in India.
  expect(await screen.findByText('Showtimes planned until Mon, 4 Jan')).toBeInTheDocument();
  expect(screen.getAllByText('No showtimes to come')).toHaveLength(1);
});
test('a cinema is found by its name, city or address', async () => {
  const cinema = (id, name, city, address) => ({ id, name, city, address, facilities: [], screens: [], isActive: true });
  let items = [cinema('k1', 'Regal', 'Cuttack', '1 Main Road'), cinema('k2', 'Palace', 'Puri', '2 Sea Road')];
  mockAdminApi(() => ({ items }));
  open('/admin/cinemas');
  const field = await screen.findByLabelText('Name, city or address');
  const names = () => screen.queryAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  for (const [text, expected] of [[' REGAL ', ['Regal']], ['puri', ['Palace']], ['sea road', ['Palace']], ['road', ['Regal', 'Palace']], ['delhi', []]]) {
    fireEvent.change(field, { target: { value: text } });
    expect(names()).toEqual(expected);
  }
  expect(screen.getByText('No cinema matches.')).toBeInTheDocument();
  cleanup();
  items = items.slice(0, 1);
  open('/admin/cinemas');
  await screen.findByRole('heading', { level: 2, name: 'Regal' });
  expect(screen.queryByLabelText('Name, city or address')).not.toBeInTheDocument();
});
test('open cinemas without showtimes are listed on their own, also with a search', async () => {
  const cinema = (id, name, isActive, lastShowAt) => ({ id, name, city: 'Puri', address: '1 Main Road', facilities: [], screens: [], isActive, lastShowAt });
  let items = [cinema('k1', 'Regal', true, '2027-01-03T19:00:00Z'), cinema('k2', 'Palace', true, null), cinema('k3', 'Closed', false, null)];
  mockAdminApi(() => ({ items }));
  open('/admin/cinemas');
  await userEvent.click(await screen.findByLabelText('Only cinemas without showtimes to come'));
  const names = () => screen.queryAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  expect(names()).toEqual(['Palace']);
  await userEvent.type(screen.getByLabelText('Name, city or address'), 'regal');
  expect(names()).toEqual([]);
  expect(screen.getByText('No cinema matches.')).toBeInTheDocument();
  cleanup();
  items = [items[0], items[2]];
  open('/admin/cinemas');
  await userEvent.click(await screen.findByLabelText('Only cinemas without showtimes to come'));
  expect(screen.getByText('Every cinema that is open for booking has showtimes.')).toBeInTheDocument();
});
test('the listed cinemas are downloaded as a spreadsheet', async () => {
  const regal = { id: 'k1', name: 'Regal', city: 'Puri', address: '1 Main Road', phone: '+91 674 123', facilities: ['parking'], screens: [{ id: 'c1', name: 'One', seatCount: 120, isActive: true }, { id: 'c2', name: 'Two', seatCount: 80, isActive: true }], isActive: true, lastShowAt: '2027-01-03T19:00:00Z', notice: null };
  mockAdminApi(() => ({ items: [regal, { ...regal, id: 'k2', name: 'Palace', phone: null, facilities: [], screens: [], isActive: false, lastShowAt: null, notice: 'Closed, sorry' }] }));
  open('/admin/cinemas');
  const button = await screen.findByRole('button', { name: 'Download as spreadsheet' });
  await userEvent.click(button);
  const [name, type, text] = saveFile.mock.lastCall;
  expect([name, type]).toEqual([expect.stringMatching(/^cinemas-\d{4}-\d\d-\d\d\.csv$/), 'text/csv']);
  expect(text.trimEnd().split('\r\n').slice(1)).toEqual([`Regal,Puri,1 Main Road,'+91 674 123,${facilities.parking},2,200,2027-01-04 00:30,Open for booking,`, 'Palace,Puri,1 Main Road,,,0,0,,Closed for booking,"Closed, sorry"']);
  const field = screen.getByLabelText('Name, city or address');
  await userEvent.type(field, 'palace');
  await userEvent.click(button);
  expect(saveFile.mock.lastCall[2]).not.toContain('Regal');
  await userEvent.type(field, 'xyz');
  expect(screen.queryByRole('button', { name: 'Download as spreadsheet' })).not.toBeInTheDocument();
});

test('an open cinema leads to the page visitors see, and a closed one does not', async () => {
  const cinema = { id: 'k1', name: 'Regal', city: 'Puri', address: '1 Main Road', facilities: [], isActive: true, screens: [], lastShowAt: null };
  mockAdminApi(() => ({ items: [cinema, { ...cinema, id: 'k2', name: 'Palace', isActive: false }] }));
  open('/admin/cinemas');
  expect(await screen.findByRole('link', { name: 'See its page: Regal' })).toHaveAttribute('href', '/cinemas/k1');
  expect(screen.queryByRole('link', { name: 'See its page: Palace' })).not.toBeInTheDocument();
});
