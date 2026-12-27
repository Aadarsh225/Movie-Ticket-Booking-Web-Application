import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readRecent, rememberMovie } from '../src/lib/recentMovies.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

const film = (id, title) => ({ ...movie, id, title });

function mockSite(gone = []) {
  return mockApi((url) => {
    const id = url.pathname.match(/^\/movies\/(m\d)$/)?.[1];
    if (gone.includes(id)) return Promise.reject(httpError(404));
    return id ? film(id, `Film ${id}`) : { items: [], page: 1, pages: 0, total: 0, average: null };
  });
}

test('films that were opened are on the home page, the latest first, until they are cleared', async () => {
  mockSite();
  const router = open('/movies/m1');
  await screen.findByRole('heading', { level: 1, name: 'Film m1' });
  await act(() => router.navigate('/movies/m2'));
  await screen.findByRole('heading', { level: 1, name: 'Film m2' });
  await act(() => router.navigate('/'));
  const section = await screen.findByRole('region', { name: 'Recently viewed' });
  expect(within(section).getAllByRole('link').map((link) => link.textContent)).toEqual(['Film m2', 'Film m1']);
  await userEvent.click(within(section).getByRole('button', { name: 'Clear recently viewed' }));
  expect(screen.queryByRole('region', { name: 'Recently viewed' })).not.toBeInTheDocument();
  expect(readRecent()).toEqual([]);
});

test('at most five films are kept, each once, and a film that is gone is dropped', async () => {
  for (const id of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm3']) rememberMovie(film(id, id));
  expect(readRecent().map((item) => item.id)).toEqual(['m3', 'm6', 'm5', 'm4', 'm2']);
  mockSite(['m6']);
  open('/movies/m6');
  await screen.findByRole('heading', { level: 1, name: 'Movie not found' });
  await waitFor(() => expect(readRecent().map((item) => item.id)).toEqual(['m3', 'm5', 'm4', 'm2']));
});

test('damaged or blocked storage is ignored', () => {
  localStorage.setItem('recent-movies', '{broken');
  expect(readRecent()).toEqual([]);
  localStorage.setItem('recent-movies', '{"id":1}');
  expect(readRecent()).toEqual([]);
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  rememberMovie(movie);
  expect(readRecent()).toEqual([]);
});
