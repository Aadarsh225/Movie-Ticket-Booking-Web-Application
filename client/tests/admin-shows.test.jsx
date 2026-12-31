import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { fromTimeField, indianDate, toTimeField } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { adminShow, httpError, mockAdminApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const cinemas = [
  { id: 'k1', name: 'Regal', city: 'Cuttack', isActive: true, screens: [{ id: 'c1', name: 'Screen 1', isActive: true }, { id: 'c2', name: 'Old hall', isActive: false }] },
  { id: 'k2', name: 'Shut', city: 'Puri', isActive: false, screens: [{ id: 'c3', name: 'Screen 1', isActive: true }] },
];
const answer = (url) =>
  ({
    '/admin/shows': page([adminShow], 2),
    '/admin/cinemas': { items: cinemas },
    '/admin/movies': page([{ ...movie, isActive: true }, { ...movie, id: 'm2', title: 'Hidden Film', isActive: false }]),
  })[url.pathname];
const NAME = 'Night Train, Sun, 10 Jan, 6:30 pm';

test('time fields are Indian time, across midnight too', () => {
  expect(toTimeField('2027-01-10T18:45:00.000Z')).toBe('2027-01-11T00:15');
  expect(fromTimeField('2027-01-11T00:15')).toBe('2027-01-10T18:45:00.000Z');
});

test('a showtime is added with prices in paise, offering only usable movies and screens', async () => {
  mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(409, 'SHOW_OVERLAP', 'Another show is using this screen at that time.'));
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: 'Add showtime' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add showtime' }));
  const movies = await dialog.findByLabelText('Movie');
  expect(within(movies).getAllByRole('option').map((option) => option.textContent)).toEqual(['Night Train']);
  expect(within(dialog.getByLabelText('Screen')).getAllByRole('option').map((option) => option.textContent)).toEqual(['Regal, Cuttack: Screen 1']);
  const fill = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  fill('Starts at (Indian time)', '2027-01-11T00:15');
  fill('Standard', '199.99');
  fill('Premium', '300');
  fill('Recliner', '450.5');
  fill('Note for customers', 'Talk with the director');
  await userEvent.selectOptions(dialog.getByLabelText('Format'), 'IMAX 2D');
  await userEvent.selectOptions(dialog.getByLabelText('Subtitles'), 'Odia');
  await userEvent.click(dialog.getByRole('button', { name: 'Save showtime' }));
  expect(post).toHaveBeenCalledWith('/admin/shows', { movieId: 'm1', screenId: 'c1', startsAt: '2027-01-10T18:45:00.000Z', format: 'IMAX 2D', language: undefined, subtitles: 'or', note: 'Talk with the director', prices: { standard: 19999, premium: 30000, recliner: 45050 } });

  // An overlap is explained in place, and the form keeps its values for another try.
  expect(await dialog.findByRole('alert')).toHaveTextContent('Another show is using this screen');
  expect(dialog.getByLabelText('Standard')).toHaveValue(199.99);
  post.mockResolvedValue({ data: adminShow });
  await userEvent.click(dialog.getByRole('button', { name: 'Save showtime' }));
  expect(await screen.findByText('The showtime was added.')).toBeInTheDocument();
});

test('changing only a price leaves the time out', async () => {
  mockAdminApi(answer);
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: adminShow });
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: `Edit ${NAME}` }));
  fireEvent.change(screen.getByLabelText('Standard'), { target: { value: '250' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save showtime' }));
  expect(patch).toHaveBeenCalledWith('/admin/shows/s1', { format: '3D', language: 'hi', subtitles: 'en', note: null, prices: { standard: 25000, premium: 30050, recliner: 45000 } });
});

test('filters go into the address and the request, and can be cleared', async () => {
  const get = mockAdminApi(answer);
  const router = open('/admin/shows?page=2');
  await screen.findByRole('option', { name: 'Regal, Cuttack' });
  await userEvent.selectOptions(screen.getByLabelText('Cinema'), 'Regal, Cuttack');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-01-10' } });
  await screen.findByRole('region', { name: 'Showtimes' });
  expect(router.state.location.search).toBe('?date=2027-01-10&cinemaId=k1');
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/shows?date=2027-01-10&cinemaId=k1&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(router.state.location.search).toBe('');
});

test('a booked showtime cannot be deleted and the reason is shown', async () => {
  mockAdminApi(answer);
  vi.spyOn(api, 'delete').mockRejectedValue(httpError(409, 'SHOW_HAS_BOOKINGS', 'This show has bookings, so it cannot be deleted.'));
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: `Delete ${NAME}` }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete showtime' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This show has bookings');
});

test('a day is repeated for the chosen cinema, and the result is reported', async () => {
  const get = mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(400, 'NO_SHOWS_TO_REPEAT', 'There are no showtimes on this day to repeat.'));
  open('/admin/shows?date=2027-01-10&cinemaId=k1');
  await screen.findByRole('option', { name: 'Regal, Cuttack' });
  await userEvent.click(screen.getByRole('button', { name: 'Repeat a day' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Repeat a day' }));
  fireEvent.change(dialog.getByLabelText('Number of days to fill'), { target: { value: '3' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Repeat showtimes' }));
  expect(post).toHaveBeenCalledWith('/admin/shows/repeat', { date: '2027-01-10', days: 3, cinemaId: 'k1' });
  expect(await dialog.findByRole('alert')).toHaveTextContent('There are no showtimes on this day');

  post.mockResolvedValue({ data: { added: 12, skipped: 1 } });
  const lists = () => get.mock.calls.filter(([url]) => url.startsWith('/admin/shows')).length;
  const before = lists();
  await userEvent.click(dialog.getByRole('button', { name: 'Repeat showtimes' }));
  expect(await screen.findByText('12 showtimes added. 1 showtime left out.')).toBeInTheDocument();
  expect(lists()).toBe(before + 1);
});

test('a showtime is cancelled after a warning about refunds, and is then marked', async () => {
  const later = { ...adminShow, startsAt: '2099-01-10T13:00:00.000Z' };
  let shows = [later];
  mockAdminApi((url) => (url.pathname === '/admin/shows' ? page(shows) : answer(url)));
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    shows = [{ ...later, cancelledAt: '2098-12-01T00:00:00.000Z', soldSeats: 0 }];
    return { data: shows[0] };
  });
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: /^Cancel Night Train/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel showtime?' }));
  expect(dialog.getByText(/23 sold seats.*full refund/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel showtime' }));
  expect(post).toHaveBeenCalledWith('/admin/shows/s1/cancel');
  expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^(Cancel|Edit) Night Train/ })).not.toBeInTheDocument();
});

test('the sold seats lead to the bookings of that showtime', async () => {
  mockAdminApi(answer);
  open('/admin/shows');
  expect(await screen.findByRole('link', { name: `23 of 126, bookings for ${NAME}` })).toHaveAttribute('href', '/admin/bookings?showId=s1');
});

test('the showtimes of one film are named, keep the other filters and lead back to all', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/movies/m1' ? movie : answer(url)));
  const router = open('/admin/movies');
  await userEvent.click(await screen.findByRole('link', { name: /^Showtimes .* of Night Train$/ }));
  expect((await screen.findByText('Night Train', { selector: 'strong' })).parentElement).toHaveTextContent('Only showtimes of Night Train');
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-01-10' } });
  await screen.findByRole('region', { name: 'Showtimes' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/shows?date=2027-01-10&movieId=m1&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Show all films' }));
  expect(router.state.location.search).toBe('?date=2027-01-10');
});

test('a whole week is repeated for a number of weeks', async () => {
  mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { added: 40, skipped: 0 } });
  open('/admin/shows?date=2027-01-10');
  await userEvent.click(await screen.findByRole('button', { name: 'Repeat a week' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Repeat a week' }));
  expect(dialog.getByLabelText('First day of the week to repeat')).toHaveValue('2027-01-10');
  fireEvent.change(dialog.getByLabelText('Number of weeks to fill'), { target: { value: '2' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Repeat showtimes' }));
  expect(post).toHaveBeenCalledWith('/admin/shows/repeat', { date: '2027-01-10', week: true, days: 14, cinemaId: undefined });
  expect(await screen.findByText('40 showtimes added.')).toBeInTheDocument();
});

test('repeating a week suggests the last seven planned days, or today when they are not known', async () => {
  // Already 4 January in India.
  let lastShowAt = '2027-01-03T19:00:00Z';
  mockAdminApi((url) => (url.pathname === '/admin/reports/stats' ? (lastShowAt ? { lastShowAt } : Promise.reject(httpError(500))) : answer(url)));
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: 'Repeat a week' }));
  expect(await screen.findByLabelText('First day of the week to repeat')).toHaveValue('2026-12-29');
  cleanup();
  lastShowAt = null;
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: 'Repeat a week' }));
  expect(await screen.findByLabelText('First day of the week to repeat')).toHaveValue(indianDate(new Date()));
});

test('a showtime says how many customers wait for a seat, but only when some do', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/shows' ? page([{ ...adminShow, waiting: 3 }, { ...adminShow, id: 's2', waiting: 0 }]) : answer(url)));
  open('/admin/shows');
  expect(await screen.findByText('3 waiting for a seat')).toBeInTheDocument();
  expect(screen.getAllByText(/waiting for a seat/)).toHaveLength(1);
});

test('the prices of the chosen days are changed by a percentage, and a refusal is explained', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/movies/m1' ? movie : answer(url)));
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(400, 'NO_SHOWS_TO_CHANGE', 'No upcoming showtimes match these choices.')).mockResolvedValue({ data: { changed: 12 } });
  open('/admin/shows?date=2027-01-10&cinemaId=k1&movieId=m1');
  await screen.findByRole('option', { name: 'Regal, Cuttack' });
  await userEvent.click(screen.getByRole('button', { name: 'Change prices' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Change prices' }));
  expect(dialog.getByText('Only showtimes of the film you chose in the list are changed.')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Last day'), { target: { value: '2027-01-12' } });
  await userEvent.type(dialog.getByLabelText('Change in percent'), '-20');
  await userEvent.click(dialog.getByRole('button', { name: 'Save new prices' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('No upcoming showtimes match these choices.');
  await userEvent.click(dialog.getByRole('button', { name: 'Save new prices' }));
  expect(post).toHaveBeenLastCalledWith('/admin/shows/prices', { from: '2027-01-10', to: '2027-01-12', cinemaId: 'k1', movieId: 'm1', percent: -20 });
  expect(await screen.findByText('12 showtimes have new prices.')).toBeInTheDocument();
});

test('a whole day can be cancelled only for a chosen day and cinema, and it asks first', async () => {
  mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { cancelled: 4, cinema: 'Regal' } });
  open('/admin/shows?date=2027-01-10');
  await screen.findByRole('option', { name: 'Regal, Cuttack' });
  expect(screen.queryByRole('button', { name: 'Cancel this whole day' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Cinema'), 'Regal, Cuttack');
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel this whole day' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Cancel the whole day?' }));
  expect(dialog.getByText(/Every showtime at Regal, Cuttack on Sun, 10 Jan that has not begun/)).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel all showtimes' }));
  expect(post).toHaveBeenCalledWith('/admin/shows/cancel-day', { date: '2027-01-10', cinemaId: 'k1' });
  expect(await screen.findByText('4 showtimes were cancelled.')).toBeInTheDocument();
});

test('a copied showtime keeps its details, and only the time is changed', async () => {
  mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: adminShow });
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: /^Copy Night Train/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Copy showtime' }));
  const time = await dialog.findByLabelText('Starts at (Indian time)');
  expect(time).toHaveValue('2027-01-10T18:30');
  fireEvent.change(time, { target: { value: '2027-01-12T21:00' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Save showtime' }));
  expect(post).toHaveBeenCalledWith('/admin/shows', { movieId: 'm1', screenId: 'c1', startsAt: '2027-01-12T15:30:00.000Z', format: '3D', language: 'hi', subtitles: 'en', note: null, prices: { standard: 20000, premium: 30050, recliner: 45000 } });
  expect(await screen.findByText('The showtime was added.')).toBeInTheDocument();
});

test('a copied showtime of a hidden film or closed screen asks for another', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/shows' ? page([{ ...adminShow, movie: { ...adminShow.movie, id: 'm2' }, screen: { id: 'c2', name: 'Old hall' } }]) : answer(url)));
  const post = vi.spyOn(api, 'post');
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: /^Copy Night Train/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Copy showtime' }));
  for (const name of ['Movie', 'Screen']) {
    expect(await dialog.findByLabelText(name)).toHaveDisplayValue('Choose one');
    expect(dialog.getByLabelText(name)).toBeInvalid();
  }
  await userEvent.click(dialog.getByRole('button', { name: 'Save showtime' }));
  expect(post).not.toHaveBeenCalled();
});

test('the form says what is already planned on the chosen screen and day', async () => {
  const [regal] = cinemas;
  const screens = [regal.screens[0], { id: 'c4', name: 'Balcony', isActive: true }];
  const plan = { items: [{ id: 'c1', name: 'Screen 1', cinema: regal, shows: [{ ...adminShow, id: 's7', movie: { id: 'm7', title: 'Last Reel' } }] }, { id: 'c4', name: 'Balcony', cinema: regal, shows: [] }] };
  const get = mockAdminApi((url) => ({ '/admin/shows/day': plan, '/admin/cinemas': { items: [{ ...regal, screens }] } })[url.pathname] ?? answer(url));
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: 'Add showtime' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Add showtime' }));
  const time = await dialog.findByLabelText('Starts at (Indian time)');
  const asked = () => get.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/admin/shows/day'));
  expect(asked()).toEqual([]);
  // The day in India, whatever the time.
  fireEvent.change(time, { target: { value: '2027-01-10T00:15' } });
  expect(await dialog.findByText(/^6:30\spm to 8:35\spm, Last Reel$/)).toBeInTheDocument();
  fireEvent.change(time, { target: { value: '2027-01-10T21:00' } });
  expect(asked()).toEqual(['/admin/shows/day?date=2027-01-10']);
  await userEvent.selectOptions(dialog.getByLabelText('Screen'), 'Regal, Cuttack: Balcony');
  expect(await dialog.findByText('Nothing else is planned on this screen that day.')).toBeInTheDocument();
  expect(dialog.queryByText(/Last Reel/)).not.toBeInTheDocument();
});

test('a showtime being changed is not named as another one on its screen, but a copied one is', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/shows/day' ? { items: [{ id: 'c1', name: 'Screen 1', cinema: cinemas[0], shows: [adminShow] }] } : answer(url)));
  open('/admin/shows');
  await userEvent.click(await screen.findByRole('button', { name: `Edit ${NAME}` }));
  expect(await screen.findByText('Nothing else is planned on this screen that day.')).toBeInTheDocument();
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
  await userEvent.click(screen.getByRole('button', { name: `Copy ${NAME}` }));
  expect(await screen.findByText(/^6:30\spm to 8:35\spm, Night Train$/)).toBeInTheDocument();
});

test('today and tomorrow are one click away, by the calendar in India', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T19:00:00Z') });
  try {
    mockAdminApi(answer);
    const router = open('/admin/shows?page=2');
    await userEvent.click(await screen.findByRole('button', { name: 'Tomorrow' }));
    expect(router.state.location.search).toBe('?date=2027-01-02');
    expect(screen.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(router.state.location.search).toBe('?date=2027-01-01');
    expect(screen.getByLabelText('Date')).toHaveValue('2027-01-01');
  } finally {
    vi.useRealTimers();
  }
});

test('the showtimes are downloaded with the filters of the list, not only this page', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/shows/export' ? 'Starts\r\n' : answer(url)));
  open('/admin/shows?date=2027-01-10&cinemaId=k1&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  expect(get).toHaveBeenCalledWith('/admin/shows/export?date=2027-01-10&cinemaId=k1');
  expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^showtimes-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFStarts\r\n');
});

test('showtimes are narrowed to a format, and then a whole day cannot be cancelled', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/shows' && url.searchParams.get('format') ? page([]) : answer(url)));
  const router = open('/admin/shows?date=2027-01-10&cinemaId=k1');
  expect(await screen.findByRole('button', { name: 'Cancel this whole day' })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Format'), 'IMAX 3D');
  expect(await screen.findByText('There are no showtimes with these filters.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancel this whole day' })).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/shows?date=2027-01-10&cinemaId=k1&format=IMAX+3D&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(router.state.location.search).toBe('');
});

test('a showtime leads to its door list, unless it was cancelled', async () => {
  mockAdminApi((url) => (url.pathname === '/admin/shows' ? page([adminShow, { ...adminShow, id: 's2', startsAt: '2027-01-11T13:00:00.000Z', cancelledAt: '2027-01-01T00:00:00.000Z' }]) : answer(url)));
  open('/admin/shows');
  expect(await screen.findByRole('link', { name: `Door list for ${NAME}` })).toHaveAttribute('href', '/admin/shows/s1/door');
  expect(screen.getAllByRole('link', { name: /^Door list/ })).toHaveLength(1);
});
