import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { formatReleaseDate, formatRuntime } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const noReviews = { items: [], page: 1, pages: 0, total: 0, average: null };
const mockMovie = (details, shows = []) =>
  mockApi((url) => {
    if (url.pathname.endsWith('/reviews')) return noReviews;
    return url.pathname.endsWith('/shows') ? { items: shows } : details;
  });

test('details show every fact, the cast and the trailer', async () => {
  mockMovie({ ...movie, trailerUrl: 'https://video.example/t', cast: [{ name: 'Asha Rao', character: 'Driver', imageUrl: null }] });
  open('/movies/m1');
  expect(screen.getByText('Loading the movie')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { level: 1, name: 'Night Train' })).toBeInTheDocument();
  for (const text of ['1 December 2026', '2 h 5 min', 'Hindi', 'Drama, Thriller', 'Asha Rao', 'Driver', 'Rated 7.8 out of 10']) {
    expect(screen.getByText(text)).toBeInTheDocument();
  }
  expect(screen.getByRole('link', { name: /trailer/ })).toHaveAttribute('href', 'https://video.example/t');
});

test('missing optional details leave no empty sections', async () => {
  mockMovie({ ...movie, overview: '', genres: [], rating: null, posterUrl: null });
  open('/movies/m1');
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByText('Genre')).not.toBeInTheDocument();
  expect(screen.queryByText(/Rated/)).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Cast' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /trailer/ })).not.toBeInTheDocument();
});

test('a broken poster is replaced by the title', async () => {
  mockMovie(movie);
  open('/movies/m1');
  fireEvent.error(await screen.findByRole('img', { name: 'Poster of Night Train' }));
  expect(screen.queryByRole('img', { name: 'Poster of Night Train' })).not.toBeInTheDocument();
  expect(screen.getAllByText('Night Train')).toHaveLength(2);
});

test.each([404, 400])('status %i shows that the movie was not found', async (status) => {
  mockApi(() => Promise.reject(httpError(status)));
  open('/movies/unknown');
  expect(await screen.findByRole('heading', { level: 1, name: 'Movie not found' })).toBeInTheDocument();
});

test('a connection failure can be retried', async () => {
  const get = mockApi(() => Promise.reject(new Error('Network Error')));
  open('/movies/m1');
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection');
  get.mockRestore();
  mockMovie(movie);
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Night Train' })).toBeInTheDocument();
});

test('durations and dates are readable', () => {
  expect(formatRuntime(45)).toBe('45 min');
  expect(formatRuntime(120)).toBe('2 h');
  expect(formatReleaseDate('2027-01-01')).toBe('1 January 2027');
});

test('showtimes are grouped by Indian day and cinema, and lead to their seats', async () => {
  const other = { ...show.cinema, id: 'k2', name: 'Lighthouse' };
  mockMovie(movie, [
    { ...show, id: 'evening', startsAt: '2027-01-10T18:00:00Z' },
    { ...show, id: 'midnight', startsAt: '2027-01-10T18:45:00Z' },
    { ...show, id: 'elsewhere', startsAt: '2027-01-11T05:00:00Z', cinema: other },
  ]);
  open('/movies/m1');
  const section = await screen.findByRole('region', { name: 'Showtimes' });
  const links = () => within(section).getAllByRole('link').map((link) => link.getAttribute('href'));
  expect(await within(section).findByRole('button', { name: 'Sun, 10 Jan' })).toHaveAttribute('aria-pressed', 'true');
  expect(links()).toEqual(['/shows/evening']);

  await userEvent.click(within(section).getByRole('button', { name: 'Mon, 11 Jan' }));
  expect(links()).toEqual(['/shows/midnight', '/shows/elsewhere']);
  expect(within(section).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Regal', 'Lighthouse']);
  expect(within(section).getByRole('link', { name: /12:15\sam.*from ₹200/i })).toBeInTheDocument();
});

test('Book tickets moves to the showtimes, even when none are open', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  mockMovie(movie);
  open('/movies/m1');
  await userEvent.click(await screen.findByRole('button', { name: 'Book tickets' }));
  expect(screen.getByRole('region', { name: 'Showtimes' })).toHaveFocus();
  expect(await screen.findByText(/No showtimes are open/)).toBeInTheDocument();
});
