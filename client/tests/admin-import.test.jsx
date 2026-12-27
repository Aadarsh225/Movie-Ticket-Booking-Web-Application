import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('a movie is searched for, imported after a failed try, and then marked as added', async () => {
  let movieId = null;
  const get = mockAdminApi(() => ({ items: [{ tmdbId: 7, title: 'Dangal', releaseDate: '2016-12-21', posterUrl: null, movieId }] }));
  open('/admin/movies/import');
  await userEvent.type(await screen.findByLabelText('Movie title'), 'dangal');
  // Nothing is asked before there is a title.
  expect(get.mock.calls.filter(([url]) => url.startsWith('/admin/tmdb'))).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));

  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(502, 'TMDB_UNAVAILABLE', 'TMDB could not be reached.'));
  await userEvent.click(await screen.findByRole('button', { name: 'Import Dangal' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('TMDB could not be reached.');
  post.mockImplementation(async () => {
    movieId = 'm1';
    return { data: { id: 'm1' } };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Import Dangal' }));
  expect(post).toHaveBeenLastCalledWith('/admin/tmdb', { tmdbId: 7 });
  expect(await screen.findByText('“Dangal” was imported.')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'Already added: edit Dangal' })).toHaveAttribute('href', '/admin/movies/m1');
});
