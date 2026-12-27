import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, open, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

const regal = { id: 'k1', name: 'Regal', city: 'Cuttack', address: '1 Main Road', facilities: ['parking', 'wheelchair'] };
const palace = { id: 'k2', name: 'Palace', city: 'Puri', address: '2 Sea Road', facilities: [] };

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
  await userEvent.click(screen.getByRole('button', { name: 'Mon, 11 Jan' }));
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
