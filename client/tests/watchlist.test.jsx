import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const answers = (saved, items = []) =>
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/watchlist') return page(items);
    if (url.pathname.startsWith('/watchlist/')) return { saved: saved.now };
    if (/\/(shows|similar)$/.test(url.pathname)) return { items: [] };
    if (url.pathname.endsWith('/reviews')) return { items: [], pages: 0, total: 0, average: null };
    return url.pathname.endsWith('/review') ? { review: null, canReview: false } : movie;
  });

test('a film is saved after a failed try and can be removed again', async () => {
  clerk.state.signedIn = true;
  const saved = { now: false };
  answers(saved);
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/movies/m1');
  await userEvent.click(await screen.findByRole('button', { name: 'Add to watchlist' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  put.mockImplementation(async () => ({ data: { saved: (saved.now = true) } }));
  await userEvent.click(screen.getByRole('button', { name: 'Add to watchlist' }));
  expect(await screen.findByText('Added to your watchlist')).toBeInTheDocument();
  const remove = vi.spyOn(api, 'delete').mockImplementation(async () => ({ data: { saved: (saved.now = false) } }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove from watchlist' }));
  expect(remove).toHaveBeenCalledWith('/watchlist/m1');
  expect(await screen.findByRole('button', { name: 'Add to watchlist' })).toBeInTheDocument();
});

test('visitors are asked to sign in and come back to the film', async () => {
  answers({ now: false });
  open('/movies/m1');
  const link = await screen.findByRole('link', { name: 'Sign in to save' });
  expect(new URL(link.href).searchParams.get('redirect_url')).toBe(`${window.location.origin}/movies/m1`);
});

test('the watchlist page lists saved films or explains how to save one', async () => {
  clerk.state.signedIn = true;
  answers({}, [movie]);
  open('/watchlist');
  expect(await screen.findByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/movies/m1');
  answers({});
  await userEvent.click(screen.getAllByRole('link', { name: 'Home' })[0]);
  await userEvent.click(screen.getByRole('link', { name: 'Watchlist' }));
  expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
});

test('the watchlist can be narrowed to films that can be booked', async () => {
  clerk.state.signedIn = true;
  const get = answers({});
  const router = open('/watchlist?page=2');
  await userEvent.click(await screen.findByLabelText('Only films I can book now'));
  expect(await screen.findByText('None of your saved films can be booked right now.')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?bookable=true');
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?bookable=true&page=1');
  await userEvent.click(screen.getByLabelText('Only films I can book now'));
  expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
});

test('the watchlist is sorted, and keeps the choice of films that can be booked', async () => {
  clerk.state.signedIn = true;
  const get = answers({}, [movie]);
  const router = open('/watchlist?bookable=true&page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Best rated first');
  expect(router.state.location.search).toBe('?bookable=true&sort=rating');
  expect(await screen.findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?bookable=true&sort=rating&page=1');
});

test('a film is removed on the watchlist page, and an emptied page leads to the one before', async () => {
  clerk.state.signedIn = true;
  answers({}, [movie]);
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  const router = open('/watchlist?page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove Night Train' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?page=2');
  remove.mockResolvedValue({ data: { saved: false } });
  await userEvent.click(screen.getByRole('button', { name: 'Remove Night Train' }));
  expect(remove).toHaveBeenLastCalledWith('/watchlist/m1');
  expect(await screen.findByText('Night Train was removed from your watchlist.')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?page=1');
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
});

test('saved films show their next showtime, or that there is none', async () => {
  clerk.state.signedIn = true;
  answers({}, [{ ...movie, nextShowAt: '2027-01-10T13:00:00Z', nextShowId: 's7' }, { ...movie, id: 'm2', title: 'Salt Road', nextShowAt: null, nextShowId: null }]);
  open('/watchlist');
  expect(await screen.findByRole('link', { name: `Next show Sun, 10 Jan, 6:30 pm of ${movie.title}, choose seats` })).toHaveAttribute('href', '/shows/s7');
  expect(screen.getAllByText('No showtimes now')).toHaveLength(1);
});

test('the watchlist is searched from the first page, and nothing found is said', async () => {
  clerk.state.signedIn = true;
  const get = answers({}, []);
  const router = open('/watchlist?bookable=true&page=2');
  await userEvent.type(await screen.findByLabelText('Title'), ' moon {Enter}');
  expect(router.state.location.search).toBe('?bookable=true&q=moon');
  expect(await screen.findByText('None of these films has this in its title.')).toBeInTheDocument();
  expect(screen.queryByText('None of your saved films can be booked right now.')).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?bookable=true&q=moon&page=1');
});

test('the listed films are shared with a link to each', async () => {
  clerk.state.signedIn = true;
  answers({}, [movie, { ...movie, id: 'm2', title: 'Salt Road' }]);
  const share = vi.fn(async () => {});
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  open('/watchlist');
  await userEvent.click(await screen.findByRole('button', { name: 'Share these films' }));
  delete navigator.share;
  const { origin } = window.location;
  expect(share).toHaveBeenCalledWith({ title: 'Films I want to see', text: `Films I want to see:\nNight Train: ${origin}/movies/m1\nSalt Road: ${origin}/movies/m2\nAll films:`, url: `${origin}/movies` });
});

test('saved films the customer has already seen are marked', async () => {
  clerk.state.signedIn = true;
  answers({}, [{ ...movie, seen: true }, { ...movie, id: 'm2', title: 'Last Reel', seen: false }]);
  open('/watchlist');
  await screen.findByRole('link', { name: 'Last Reel' });
  expect(screen.getAllByText('You have seen it')).toHaveLength(1);
});

test('the watchlist can begin with the film that is shown next', async () => {
  clerk.state.signedIn = true;
  const get = answers({}, [movie]);
  open('/watchlist');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Next show first');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?sort=next&page=1');
});

test('films already seen can be left out, together with those that cannot be booked', async () => {
  clerk.state.signedIn = true;
  const get = answers({}, []);
  const router = open('/watchlist');
  await userEvent.click(await screen.findByLabelText('Only films I have not seen'));
  expect(await screen.findByText('There is no saved film left that you have not seen.')).toBeInTheDocument();
  expect(screen.queryByText('Nothing saved yet')).not.toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Only films I can book now'));
  expect(await screen.findByText('None of your saved films that you have not seen can be booked right now.')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?bookable=true&unseen=true');
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?bookable=true&unseen=true&page=1');
});

test('the watchlist is narrowed to a genre that a saved film has', async () => {
  clerk.state.signedIn = true;
  let genres = ['Drama', 'Thriller'];
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/watchlist/genres') return { items: genres };
    return page(url.searchParams.get('genre') === 'Thriller' ? [] : [movie]);
  });
  const router = open('/watchlist?page=2');
  const field = await screen.findByLabelText('Genre');
  expect([...field.options].map((option) => option.text)).toEqual(['Any genre', 'Drama', 'Thriller']);
  await userEvent.selectOptions(field, 'Thriller');
  expect(router.state.location.search).toBe('?genre=Thriller');
  expect(await screen.findByText('None of your saved films fits these choices.')).toBeInTheDocument();
  expect(screen.queryByText('Nothing saved yet')).not.toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?genre=Thriller&page=1');
  cleanup();
  genres = ['Drama'];
  open('/watchlist');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByLabelText('Genre')).not.toBeInTheDocument();
});

test('the watchlist can begin with the shortest film', async () => {
  clerk.state.signedIn = true;
  const get = answers({}, [movie]);
  open('/watchlist');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Shortest first');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?sort=shortest&page=1');
});
test('all films that were seen are removed at once, after a question', async () => {
  clerk.state.signedIn = true;
  let items = [{ ...movie, seen: true }];
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : page(items, 2)));
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  const router = open('/watchlist?page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove all films I have seen' }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove films' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  remove.mockImplementation(async () => {
    items = [{ ...movie, id: 'm2', title: 'Salt Road', seen: false }];
    return { data: { removed: 21 } };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Remove films' }));
  expect(remove).toHaveBeenLastCalledWith('/watchlist/seen');
  expect(await screen.findByText('21 films were removed from your watchlist.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  expect(await screen.findByRole('link', { name: 'Salt Road' })).toBeInTheDocument();
  expect(router.state.location.search).toBe('?page=1');
  expect(screen.queryByRole('button', { name: 'Remove all films I have seen' })).not.toBeInTheDocument();
});
test('a film removed by mistake is put back, also after a failed try', async () => {
  clerk.state.signedIn = true;
  let items = [movie];
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : page(items)));
  vi.spyOn(api, 'delete').mockImplementation(async () => {
    items = [];
    return { data: { saved: false } };
  });
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/watchlist');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove Night Train' }));
  const back = await screen.findByRole('button', { name: 'Put Night Train back' });
  await screen.findByText('Nothing saved yet');
  await userEvent.click(back);
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  put.mockImplementation(async () => {
    items = [movie];
    return { data: { saved: true } };
  });
  await userEvent.click(back);
  expect(put).toHaveBeenLastCalledWith('/watchlist/m1');
  expect(await screen.findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
  expect(screen.getByText('Night Train is back on your watchlist.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Put Night Train back' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
});


test('a film is chosen from all pages that fit, a failure is explained, and one film needs no choice', async () => {
  clerk.state.signedIn = true;
  const film = (number) => ({ ...movie, id: `f${number}`, title: `Film ${number}` });
  let total = 5;
  // Two films on a page.
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/watchlist/genres') return { items: [] };
    if (url.pathname !== '/watchlist') return url.pathname.startsWith('/movies/f') && url.pathname.split('/').length === 3 ? film(url.pathname.slice(9)) : { items: [] };
    const shown = Number(url.searchParams.get('page'));
    return { items: Array.from({ length: Math.min(2, total - (shown - 1) * 2) }, (_, index) => film((shown - 1) * 2 + index)), page: shown, pages: Math.ceil(total / 2), total };
  });
  const random = vi.spyOn(Math, 'random');
  for (const [page, chance, expected] of [[1, 0.999, 'f4'], [3, 0.7, 'f3'], [3, 0, 'f0'], [2, 0.5, 'f2']]) {
    random.mockReturnValue(chance);
    const router = open(`/watchlist?bookable=true&page=${page}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Choose a film for me' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/movies/${expected}`));
    cleanup();
  }
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?bookable=true&page=3');
  open('/watchlist');
  const button = await screen.findByRole('button', { name: 'Choose a film for me' });
  get.mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  cleanup();
  total = 1;
  open('/watchlist');
  await screen.findByRole('link', { name: 'Film 0' });
  expect(screen.queryByRole('button', { name: 'Choose a film for me' })).not.toBeInTheDocument();
});

test('the films are counted, and every choice but the order is cleared at once', async () => {
  clerk.state.signedIn = true;
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/watchlist/genres') return { items: ['Crime', 'Drama'] };
    if (url.searchParams.get('genre') === 'Crime') return page([]);
    return { ...page([movie]), total: url.searchParams.has('genre') ? 1 : 12 };
  });
  const router = open('/watchlist?genre=Drama&unseen=true&sort=title');
  expect(await screen.findByText('1 film with these choices')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Genre'), 'Crime');
  await screen.findByText('None of your saved films fits these choices.');
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(await screen.findByText('12 films saved')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?sort=title');
  expect(get.mock.calls.map(([url]) => url)).toContain('/watchlist?sort=title&page=1');
  expect(screen.queryByRole('button', { name: 'Clear these choices' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Watchlist' })).toHaveFocus();
});
