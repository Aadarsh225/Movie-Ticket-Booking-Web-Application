import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const saved = {
  ...movie,
  certificate: 'A',
  popularity: 5,
  isFeatured: true,
  isActive: true,
  cast: [
    { name: 'Asha Rao', character: 'The guard', imageUrl: 'https://img.example/a.jpg' },
    { name: 'John Mathew', character: null, imageUrl: null },
  ],
};
const answer = (url) => (url.pathname === '/admin/movies' ? page([saved, { ...saved, id: 'm2', title: 'Old Film', isActive: false }]) : saved);

test('a new movie is sent with proper types and empty fields as null', async () => {
  mockAdminApi(answer);
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: saved });
  const router = open('/admin/movies/new');
  await screen.findByLabelText('Title');
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill('Title', ' Night Train ');
  fill('Genres', 'Drama, , Crime');
  fill('Length in minutes', '125');
  await userEvent.selectOptions(screen.getByLabelText('Language'), 'Odia');
  fill('Release date', '2026-12-01');
  await userEvent.selectOptions(screen.getByLabelText('Age rating'), 'UA 13+');
  fill('Cast', 'Asha Rao as The guard\n\nJohn Mathew');
  await userEvent.click(screen.getByRole('button', { name: 'Save movie' }));
  expect(post).toHaveBeenCalledWith('/admin/movies', {
    title: 'Night Train',
    overview: '',
    genres: ['Drama', 'Crime'],
    runtime: 125,
    language: 'or',
    releaseDate: '2026-12-01',
    rating: null,
    certificate: 'UA 13+',
    popularity: 0,
    cast: [
      { name: 'Asha Rao', character: 'The guard', imageUrl: null },
      { name: 'John Mathew', character: null, imageUrl: null },
    ],
    posterUrl: null,
    backdropUrl: null,
    trailerUrl: null,
    isFeatured: false,
    isActive: true,
  });
  expect(await screen.findByText('“Night Train” was saved.')).toBeInTheDocument();
  await waitFor(() => expect(router.state.location.pathname).toBe('/admin/movies'));
});

test('saving an unchanged movie sends back what was stored', async () => {
  mockAdminApi(answer);
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: saved });
  open('/admin/movies/m1');
  await userEvent.click(await screen.findByRole('button', { name: 'Save movie' }));
  const { id, ...values } = saved;
  expect(patch).toHaveBeenCalledWith(`/admin/movies/${id}`, values);
});

test('a refused field is named and what was typed stays', async () => {
  mockAdminApi(answer);
  const failure = httpError(400, 'VALIDATION_FAILED', 'Some of the information is not valid.');
  failure.response.data.error.details = [{ field: 'cast.0.name', message: 'Name is too long' }];
  vi.spyOn(api, 'patch').mockRejectedValue(failure);
  open('/admin/movies/m1');
  const title = await screen.findByLabelText('Title');
  await userEvent.type(title, ' 2');
  await userEvent.click(screen.getByRole('button', { name: 'Save movie' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Some of the information is not valid.');
  expect(screen.getByLabelText('Cast')).toHaveAccessibleDescription('Name is too long');
  expect(title).toHaveValue('Night Train 2');
});

test('deleting asks first and says when the movie was only hidden', async () => {
  mockAdminApi(answer);
  const remove = vi.spyOn(api, 'delete').mockResolvedValue({ data: { result: 'archived' } });
  open('/admin/movies');
  expect(within(await screen.findByRole('row', { name: /Old Film/ })).getByText('Hidden')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Delete Night Train' }));
  expect(remove).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Delete movie' }));
  expect(remove).toHaveBeenCalledWith('/admin/movies/m1');
  expect(await screen.findByText(/hidden instead of deleted/)).toBeInTheDocument();
});

test('films without showtimes can be listed', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/movies?page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Without showtimes');
  expect(router.state.location.search).toBe('?state=unplanned');
  expect(await screen.findByText('No movie matches this search.')).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/admin/movies?state=unplanned&page=1');
});

test('the list says how many people saved a film and can begin with the most wanted', async () => {
  const get = mockAdminApi(() => page([{ ...saved, savedBy: 37 }]));
  const router = open('/admin/movies?state=unplanned');
  expect(await screen.findByRole('cell', { name: '37' })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Most wanted first');
  expect(router.state.location.search).toBe('?state=unplanned&sort=wanted');
  await screen.findByRole('cell', { name: '37' });
  expect(get.mock.lastCall[0]).toBe('/admin/movies?state=unplanned&sort=wanted&page=1');
});

test('films with missing details are listed with what is missing', async () => {
  const get = mockAdminApi(() => page([{ ...saved, posterUrl: null, overview: '' }, { ...saved, id: 'm2', title: 'Unrated', certificate: null }]));
  open('/admin/movies');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByText(/^Missing:/)).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Show'), 'Missing details');
  expect(await screen.findByText('Missing: poster, description')).toBeInTheDocument();
  expect(screen.getByText('Missing: age rating')).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/admin/movies?state=incomplete&page=1');
});

test('the list shows what customers think of a film, leads to the reviews and can begin with the worst', async () => {
  const get = mockAdminApi(() => page([{ ...saved, stars: 4.25, reviewCount: 4 }, { ...saved, id: 'm2', title: 'Unseen', stars: null, reviewCount: 0 }]));
  open('/admin/movies');
  expect(await screen.findByRole('link', { name: '4.3 of 5, reviews of Night Train' })).toHaveAttribute('href', '/admin/reviews?show=all&q=Night+Train');
  expect(screen.getByText('4 reviews')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Unseen/ })).toHaveTextContent('None yet');
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Worst reviewed first');
  await screen.findByText('4 reviews');
  expect(get.mock.lastCall[0]).toBe('/admin/movies?sort=worst&page=1');
});

test('the list says how many showtimes of a film can still be booked', async () => {
  mockAdminApi(() => page([{ ...saved, upcomingShows: 24, savedBy: 37 }]));
  open('/admin/movies');
  expect(await screen.findByRole('link', { name: 'Showtimes (24) of Night Train' })).toHaveTextContent('Showtimes (24)');
  expect(screen.getByRole('cell', { name: '37' })).toBeInTheDocument();
});

test('the list can begin with the films that have the fewest showtimes', async () => {
  const get = mockAdminApi(() => page([{ ...saved, upcomingShows: 0 }]));
  const router = open('/admin/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Fewest showtimes first');
  expect(router.state.location.search).toBe('?sort=fewest');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.lastCall[0]).toBe('/admin/movies?sort=fewest&page=1');
});

test('the films are downloaded with the filters and order of the list, not only this page', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/movies/export' ? 'Title\r\n' : answer(url)));
  open('/admin/movies?q=train&state=featured&sort=wanted&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  expect(get).toHaveBeenCalledWith('/admin/movies/export?q=train&state=featured&sort=wanted');
  expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^films-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFTitle\r\n');
});
test('films can be listed from A to Z', async () => {
  const get = mockAdminApi(() => page([saved]));
  open('/admin/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Title A to Z');
  await vi.waitFor(() => expect(get.mock.calls.map(([url]) => url)).toContain('/admin/movies?sort=title&page=1'));
});

test('the page visitors see is one click away, unless the film is hidden', async () => {
  let film = saved;
  mockAdminApi(() => film);
  open('/admin/movies/m1');
  expect(await screen.findByRole('link', { name: 'See its page' })).toHaveAttribute('href', '/movies/m1');
  cleanup();
  film = { ...saved, isActive: false };
  open('/admin/movies/m1');
  await screen.findByLabelText('Title');
  expect(screen.queryByRole('link', { name: 'See its page' })).not.toBeInTheDocument();
});
