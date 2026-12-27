import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const list = (items, total = items.length) => ({ items, page: 1, pages: 1, total });
const other = { ...movie, id: 'm2', title: 'Salt Road' };

function mockHome(sections) {
  return mockApi((url) => {
    const answer = sections[url.searchParams.get('section') ?? 'popular'] ?? list([]);
    return answer instanceof Error ? Promise.reject(answer) : answer;
  });
}

test('the visitor can switch between featured movies', async () => {
  mockHome({ featured: list([movie, other]) });
  open('/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Night Train' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Salt Road' }));
  expect(screen.getByRole('heading', { level: 1, name: 'Salt Road' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View movie' })).toHaveAttribute('href', '/movies/m2');
});

test('an empty catalogue still gives a useful page', async () => {
  mockHome({});
  open('/');
  expect(await screen.findByRole('heading', { level: 1, name: 'The best seat is still free' })).toBeInTheDocument();
  expect(await screen.findByText(/No showtimes are open/)).toBeInTheDocument();
  expect(await screen.findByText('No movies have been added yet.')).toBeInTheDocument();
});

test('one failing section does not hide the others', async () => {
  mockHome({ featured: httpError(500), 'now-showing': httpError(500, 'X', 'Broken'), popular: list([movie], 9) });
  open('/');
  const now = await screen.findByRole('region', { name: 'Now showing' });
  expect(await within(now).findByRole('alert')).toHaveTextContent('Broken');
  const popular = screen.getByRole('region', { name: 'Popular' });
  expect(await within(popular).findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
  expect(within(popular).getByRole('link', { name: 'See all 9, Popular' })).toHaveAttribute('href', '/movies?sort=popular');
});

test('searching opens the movie list with the typed title', async () => {
  mockApi((url) => (url.pathname === '/movies/filters' ? { genres: [], languages: [] } : list([])));
  const router = open('/');
  await userEvent.type(await screen.findByLabelText('Search for a movie or actor'), ' tom & jerry {Enter}');
  await screen.findByRole('heading', { level: 1, name: 'Movies' });
  expect(new URLSearchParams(router.state.location.search).get('q')).toBe('tom & jerry');
});

test('best sellers appear only when tickets were sold this week', async () => {
  mockHome({ 'best-sellers': list([other]) });
  open('/');
  expect(within(await screen.findByRole('region', { name: 'Best sellers this week' })).getByRole('link', { name: 'Salt Road' })).toBeInTheDocument();
  cleanup();
  vi.restoreAllMocks();
  mockHome({ 'best-sellers': httpError(500) });
  open('/');
  await screen.findByText('No movies have been added yet.');
  expect(screen.queryByRole('region', { name: 'Best sellers this week' })).not.toBeInTheDocument();
});
