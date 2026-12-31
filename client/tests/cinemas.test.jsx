import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open, seat, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

const regal = { id: 'k1', name: 'Regal', city: 'Cuttack', address: '1 Main Road', facilities: ['parking', 'wheelchair'], formats: ['2D'] };
const palace = { id: 'k2', name: 'Palace', city: 'Puri', address: '2 Sea Road', facilities: [], formats: [] };

test('cinemas are listed and narrowed to a city, which also counts elsewhere', async () => {
  mockApi(() => ({ items: [regal, palace] }));
  open('/cinemas');
  expect(await screen.findByRole('link', { name: 'Regal' })).toHaveAttribute('href', '/cinemas/k1');
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Puri');
  expect(screen.queryByRole('link', { name: 'Regal' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Palace' })).toBeInTheDocument();
  expect(localStorage.getItem('city')).toBe('Puri');
});

test('a remembered city without a cinema, and no cinemas at all, are explained', async () => {
  localStorage.setItem('city', 'Rourkela');
  const get = mockApi(() => ({ items: [regal] }));
  open('/cinemas');
  expect(await screen.findByText(/no cinema in Rourkela/)).toBeInTheDocument();
  get.mockRestore();
  mockApi(() => ({ items: [] }));
  open('/cinemas');
  expect(await screen.findByRole('heading', { name: 'No cinemas are open yet' })).toBeInTheDocument();
});

test('a cinema shows its films day by day', async () => {
  const other = { ...show.movie, id: 'm2', title: 'Paper Moons' };
  mockApi(() => ({ ...regal, shows: [show, { ...show, id: 's2', startsAt: '2027-01-10T16:00:00.000Z' }, { ...show, id: 's3', startsAt: '2027-01-11T05:00:00.000Z', movie: other }] }));
  open('/cinemas/k1');
  expect(await screen.findByRole('heading', { level: 1, name: 'Regal' })).toBeInTheDocument();
  const films = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  const times = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href'));
  expect([films(), times()]).toEqual([['Night Train'], ['/shows/s1', '/shows/s2']]);
  await userEvent.click(screen.getByRole('button', { name: /^Mon, 11 Jan/ }));
  expect([films(), times()]).toEqual([['Paper Moons'], ['/shows/s3']]);
  expect(screen.getByRole('link', { name: 'Paper Moons' })).toHaveAttribute('href', '/movies/m2');
  expect(within(screen.getByRole('list', { name: 'Facilities' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Parking', 'Wheelchair access']);
  expect(screen.getByRole('link', { name: /Find it on the map/ })).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Regal%2C+1+Main+Road%2C+Cuttack');
});

test('a cinema without shows and an unknown cinema are explained', async () => {
  const get = mockApi(() => ({ ...regal, shows: [] }));
  open('/cinemas/k1');
  expect(await screen.findByText(/No showtimes are open for booking here/)).toBeInTheDocument();
  get.mockRestore();
  mockApi(() => Promise.reject(httpError(404)));
  open('/cinemas/k9');
  expect(await screen.findByRole('heading', { level: 1, name: 'Cinema not found' })).toBeInTheDocument();
});

test('showtimes that are nearly or completely full say so', async () => {
  const at = (id, takenSeats) => ({ ...show, id, takenSeats });
  mockApi(() => ({ ...regal, shows: [at('s1', 79), at('s2', 80), at('s3', 100)] }));
  open('/cinemas/k1');
  const links = await screen.findAllByRole('link', { name: /from ₹200/ });
  expect(links.map((link) => link.textContent.match(/₹200(.*)/)[1])).toEqual(['', 'Filling fast, 20 left', 'Sold out']);
});

test('favourite cinemas come first in the list and in the showtimes of a film', async () => {
  const at = (id, cinema) => ({ ...show, id, cinema });
  mockApi((url) => {
    if (url.pathname === '/cinemas') return { items: [regal, palace] };
    if (url.pathname === '/cinemas/k2') return { ...palace, shows: [] };
    if (url.pathname === '/movies/m1/shows') return { items: [at('s1', regal), at('s2', palace)] };
    if (url.pathname === '/movies/m1') return movie;
    return { items: [], total: 0, pages: 0 };
  });
  const router = open('/cinemas/k2');
  await userEvent.click(await screen.findByRole('button', { name: 'Add to favourites' }));
  expect(screen.getByRole('button', { name: 'Remove from favourites' })).toBeInTheDocument();
  const names = (level) => screen.getAllByRole('heading', { level, name: /Regal|Palace/ }).map((heading) => heading.textContent);

  await act(() => router.navigate('/cinemas'));
  await screen.findByRole('link', { name: 'Regal' });
  expect(names(2)).toEqual(['Palace', 'Regal']);
  expect(screen.getAllByText('Favourite')).toHaveLength(1);
  await act(() => router.navigate('/movies/m1'));
  await screen.findByRole('link', { name: 'Regal' });
  expect(names(3)).toEqual(['Palace', 'Regal']);

  await act(() => router.navigate('/cinemas/k2'));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from favourites' }));
  expect(JSON.parse(localStorage.getItem('favourite-cinemas'))).toEqual([]);
});

test('a damaged list of favourites does not break the page', async () => {
  localStorage.setItem('favourite-cinemas', '{broken');
  mockApi(() => ({ items: [regal] }));
  open('/cinemas');
  expect(await screen.findByRole('link', { name: 'Regal' })).toBeInTheDocument();
  expect(screen.queryByText('Favourite')).not.toBeInTheDocument();
});

test('a message about the cinema is shown on its page and before choosing seats', async () => {
  const cinema = { ...regal, notice: 'The lift is broken' };
  mockApi((url) => (url.pathname.startsWith('/cinemas') ? { ...cinema, shows: [] } : url.pathname.endsWith('/seats') ? { items: [seat('A1')] } : { ...show, cinema }));
  open('/cinemas/k1');
  expect(await screen.findByText('The lift is broken')).toBeInTheDocument();
  cleanup();
  open('/shows/s1');
  expect(await screen.findByText('The lift is broken')).toBeInTheDocument();
});

test('cinemas are narrowed to a facility, together with the city', async () => {
  mockApi(() => ({ items: [regal, palace] }));
  const router = open('/cinemas');
  const field = await screen.findByLabelText('Facility');
  expect([...field.options].map((option) => option.text)).toEqual(['Any facility', 'Parking', 'Wheelchair access']);
  await userEvent.selectOptions(field, 'Parking');
  expect(router.state.location.search).toBe('?facility=parking');
  expect(screen.getByRole('link', { name: 'Regal' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Palace' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Puri');
  expect(screen.getByText('No cinema matches. Choose another city or facility.')).toBeInTheDocument();
});

test('without any facilities there is nothing to choose', async () => {
  mockApi(() => ({ items: [palace] }));
  open('/cinemas');
  await screen.findByRole('link', { name: 'Palace' });
  expect(screen.queryByLabelText('Facility')).not.toBeInTheDocument();
});

test('a cinema with a phone number can be called', async () => {
  mockApi(() => ({ ...regal, phone: '+91 (674) 123-4567', shows: [] }));
  open('/cinemas/k1');
  expect(await screen.findByRole('link', { name: 'Call +91 (674) 123-4567' })).toHaveAttribute('href', 'tel:+916741234567');
});

test('the showtimes of a cinema are narrowed like those of a film', async () => {
  const other = { ...show, id: 's2', startsAt: '2027-01-11T05:00:00.000Z', language: 'en', movie: { ...show.movie, id: 'm2', title: 'Paper Moons' } };
  mockApi(() => ({ ...regal, shows: [show, other] }));
  open('/cinemas/k1');
  await userEvent.selectOptions(await screen.findByLabelText('Language'), 'English');
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Paper Moons']);
  expect(screen.queryByRole('button', { name: 'Sun, 10 Jan' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Time of day'), 'Evening, 5 to 9');
  expect(screen.getByText('No showtime matches all of these choices. Change one of them.')).toBeInTheDocument();
  // Both have the same format, so there is nothing to choose.
  expect(screen.queryByLabelText('Format')).not.toBeInTheDocument();
});

test('each cinema says how many films it shows', async () => {
  mockApi(() => ({ items: [{ ...regal, films: 1, nextShowAt: show.startsAt }, { ...palace, films: 12 }, { ...palace, id: 'k3', name: 'Quiet', films: 0 }] }));
  open('/cinemas');
  expect(await screen.findByText('1 film showing')).toBeInTheDocument();
  expect(screen.getByText('Next show Sun, 10 Jan, 6:30 pm')).toBeInTheDocument();
  expect(screen.getAllByText(/^Next show/)).toHaveLength(1);
  expect(screen.getByText('12 films showing')).toBeInTheDocument();
  expect(screen.getByText('No showtimes yet')).toBeInTheDocument();
});

test('a cinema can be shared by name', async () => {
  mockApi(() => ({ ...regal, shows: [] }));
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  open('/cinemas/k1');
  await userEvent.click(await screen.findByRole('button', { name: 'Share' }));
  expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Regal, Cuttack' }));
  delete navigator.share;
});

test('the showtimes of a film can be narrowed to favourite cinemas, when there are others too', async () => {
  localStorage.setItem('favourite-cinemas', '["k2"]');
  mockApi((url) => {
    if (url.pathname === '/movies/m1/shows') return { items: [{ ...show, cinema: regal }, { ...show, id: 's2', cinema: palace }] };
    return url.pathname === '/movies/m1' ? movie : { items: [], total: 0, pages: 0 };
  });
  open('/movies/m1');
  await userEvent.click(await screen.findByLabelText('Only my favourite cinemas'));
  expect(screen.getByRole('link', { name: 'Palace' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Regal' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Cuttack');
  expect(screen.queryByLabelText('Only my favourite cinemas')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Regal' })).toBeInTheDocument();
});

test('cinemas are found by words of their name or address, within the chosen city', async () => {
  mockApi(() => ({ items: [regal, palace] }));
  open('/cinemas');
  const field = await screen.findByLabelText('Name or address');
  await userEvent.type(field, ' road SEA');
  expect(screen.getByRole('link', { name: 'Palace' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Regal' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Cuttack');
  expect(screen.getByText('No cinema matches. Try fewer words, or another city or facility.')).toBeInTheDocument();
  await userEvent.clear(field);
  expect(screen.getByRole('link', { name: 'Regal' })).toBeInTheDocument();
});

test('a film is found among those of a cinema, also when it is not on today', async () => {
  const other = { ...show, id: 's2', startsAt: '2027-01-11T05:00:00.000Z', movie: { ...show.movie, id: 'm2', title: 'Paper Moons' } };
  let shows = [show, other];
  mockApi(() => ({ ...regal, shows }));
  open('/cinemas/k1');
  const field = await screen.findByLabelText('Film');
  await userEvent.type(field, ' MOON');
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Paper Moons']);
  expect(screen.getByRole('button', { name: /^Mon, 11 Jan/ })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.type(field, 'x');
  expect(screen.getByText('No film showing here has this in its title.')).toBeInTheDocument();
  await userEvent.clear(field);
  expect(screen.getByRole('heading', { level: 2, name: 'Night Train' })).toBeInTheDocument();
  cleanup();
  // With one film there is nothing to find.
  shows = [show, { ...show, id: 's3' }];
  open('/cinemas/k1');
  await screen.findByRole('heading', { level: 2, name: 'Night Train' });
  expect(screen.queryByLabelText('Film')).not.toBeInTheDocument();
});

test('the showtimes of a cinema are summed up, without prices of sold-out shows', async () => {
  let shows = [show, { ...show, id: 's2', movie: { ...show.movie, id: 'm2', title: 'Paper Moons' }, prices: { standard: 9900, premium: 9900, recliner: 9900 }, takenSeats: show.seatCount }, { ...show, id: 's3', startsAt: '2027-01-11T05:00:00.000Z' }];
  mockApi(() => ({ ...regal, shows }));
  open('/cinemas/k1');
  expect(await screen.findByText(/^3 showtimes of 2 films, tickets from ₹200/)).toBeInTheDocument();
  expect(screen.getByText(/^The last one so far is on Mon, 11 Jan/)).toBeInTheDocument();
  cleanup();
  shows = [{ ...show, takenSeats: show.seatCount }];
  open('/cinemas/k1');
  expect(await screen.findByText('1 showtime of 1 film, all sold out')).toBeInTheDocument();
});

test('cinemas are sorted by films or by the next show, with favourites first', async () => {
  const cinema = (id, name, films, nextShowAt) => ({ ...regal, id, name, films, nextShowAt });
  mockApi(() => ({ items: [cinema('k1', 'Apsara', 0, null), cinema('k2', 'Galaxy', 2, '2027-01-11T10:00:00Z'), cinema('k3', 'Palace', 9, '2027-01-12T10:00:00Z'), cinema('k4', 'Regal', 2, '2027-01-10T10:00:00Z')] }));
  const router = open('/cinemas');
  const names = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  await screen.findByRole('link', { name: 'Apsara' });
  expect(names()).toEqual(['Apsara', 'Galaxy', 'Palace', 'Regal']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Most films first');
  expect(names()).toEqual(['Palace', 'Galaxy', 'Regal', 'Apsara']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Earliest show first');
  expect(names()).toEqual(['Regal', 'Galaxy', 'Palace', 'Apsara']);
  expect(router.state.location.search).toBe('?sort=next');
  cleanup();
  localStorage.setItem('favourite-cinemas', '["k3"]');
  open('/cinemas?sort=next');
  await screen.findByRole('link', { name: 'Apsara' });
  expect(names()).toEqual(['Palace', 'Regal', 'Galaxy', 'Apsara']);
});

test('cinemas are narrowed to a format, which stays in the address, and none is explained', async () => {
  mockApi(() => ({ items: [{ ...regal, formats: ['2D', 'IMAX 3D'] }, { ...palace, formats: ['2D'] }] }));
  const router = open('/cinemas');
  const field = await screen.findByLabelText('Format');
  expect([...field.options].map((option) => option.text)).toEqual(['Any format', '2D', 'IMAX 3D']);
  await userEvent.selectOptions(field, 'IMAX 3D');
  expect(router.state.location.search).toBe('?format=IMAX+3D');
  expect(screen.getByRole('link', { name: 'Regal' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Palace' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Puri');
  expect(screen.getByText('No cinema matches. Choose another city, facility or format.')).toBeInTheDocument();
  cleanup();
  localStorage.clear();
  mockApi(() => ({ items: [regal, palace] }));
  open('/cinemas');
  await screen.findByRole('link', { name: 'Regal' });
  expect(screen.queryByLabelText('Format')).not.toBeInTheDocument();
});

test('cinemas say from what price they sell tickets and are sorted by it', async () => {
  const cinema = (id, name, lowestPrice) => ({ ...regal, id, name, films: 1, lowestPrice });
  mockApi(() => ({ items: [cinema('k1', 'Apsara', null), cinema('k2', 'Galaxy', 25000), cinema('k3', 'Palace', 9000)] }));
  open('/cinemas');
  expect(await screen.findByText('Tickets from ₹90')).toBeInTheDocument();
  expect(screen.getAllByText(/^Tickets from/)).toHaveLength(2);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Lowest price first');
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Palace', 'Galaxy', 'Apsara']);
});

test('the list is narrowed to favourite cinemas when that changes something', async () => {
  localStorage.setItem('favourite-cinemas', '["k2"]');
  mockApi(() => ({ items: [regal, palace] }));
  open('/cinemas');
  await userEvent.click(await screen.findByLabelText('Only my favourite cinemas'));
  expect(screen.getByRole('link', { name: 'Palace' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Regal' })).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Cuttack');
  expect(screen.getByText(/^None of your favourite cinemas matches/)).toBeInTheDocument();
  cleanup();
  localStorage.setItem('favourite-cinemas', '[]');
  open('/cinemas');
  expect(await screen.findByRole('link', { name: 'Regal' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Only my favourite cinemas')).not.toBeInTheDocument();
});
test('a cinema names its screens with their seats and wheelchair spaces', async () => {
  let screens = [{ id: 'r1', name: 'Screen 1', seats: 120, wheelchairSpaces: 2 }, { id: 'r2', name: 'Screen 2', seats: 80, wheelchairSpaces: 0 }];
  mockApi(() => ({ ...regal, shows: [], screens }));
  open('/cinemas/k1');
  const section = await screen.findByRole('region', { name: 'Screens' });
  expect(within(section).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Screen 1120 seats2 of them are wheelchair spaces', 'Screen 280 seats']);
  cleanup();
  screens = [];
  open('/cinemas/k1');
  await screen.findByRole('heading', { level: 1, name: 'Regal' });
  expect(screen.queryByRole('region', { name: 'Screens' })).not.toBeInTheDocument();
});
test('the address of a cinema can be copied', async () => {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  mockApi(() => ({ ...regal, shows: [] }));
  open('/cinemas/k1');
  await user.click(await screen.findByRole('button', { name: 'Copy address' }));
  expect(writeText).toHaveBeenCalledWith('Regal, 1 Main Road, Cuttack');
  expect(await screen.findByText('Regal, 1 Main Road, Cuttack was copied.')).toBeInTheDocument();
  delete navigator.clipboard;
});

test('every choice for the cinemas is cleared at once, but not their order', async () => {
  mockApi(() => ({ items: [regal, palace] }));
  const router = open('/cinemas?facility=parking&sort=films');
  await screen.findByRole('link', { name: 'Regal' });
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Puri');
  await userEvent.type(screen.getByLabelText('Name or address'), 'sea');
  expect(screen.queryByRole('link', { name: 'Palace' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(screen.getByRole('link', { name: 'Regal' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Palace' })).toBeInTheDocument();
  expect(router.state.location.search).toBe('?sort=films');
  expect(localStorage.getItem('city')).toBe('');
  expect(screen.getByLabelText('Name or address')).toHaveValue('');
  expect(screen.getByLabelText('Name or address')).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Clear these choices' })).not.toBeInTheDocument();
});
