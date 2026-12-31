import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const list = (items, extra) => ({ items, page: 1, pages: 1, total: items.length, ...extra });
const filters = { genres: ['Drama', 'Thriller'], languages: ['en', 'hi'], cities: ['Cuttack', 'Puri'], years: [2026, 2025] };

function mockList(answer) {
  return mockApi((url) => (url.pathname === '/movies/filters' ? filters : answer(url.searchParams)));
}

test('filters in the address are applied on load, so a refresh keeps them', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(Object.fromEntries(query));
    return list([movie]);
  });
  open('/movies?q=night&genre=Drama&sort=title&page=2');
  expect(await screen.findByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/movies/m1');
  expect(seen.at(-1)).toEqual({ q: 'night', genre: 'Drama', sort: 'title', page: '2' });
  expect(screen.getByLabelText('Movie or actor')).toHaveValue('night');
  expect(screen.getByLabelText('Genre')).toHaveValue('Drama');
  expect(screen.getByLabelText('Sort by')).toHaveValue('title');
});

test('searching and filtering update the address and return to page one', async () => {
  mockList(() => list([movie], { pages: 3, total: 50 }));
  const router = open('/movies?page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Language'), await screen.findByRole('option', { name: 'Hindi' }));
  expect(router.state.location.search).toBe('?language=hi');
  await userEvent.type(screen.getByLabelText('Movie or actor'), '  train {Enter}');
  await waitFor(() => expect(router.state.location.search).toBe('?language=hi&q=train'));
  await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
  expect(router.state.location.search).toBe('?language=hi&q=train&page=2');
  await act(() => router.navigate(-2));
  expect(screen.getByLabelText('Movie or actor')).toHaveValue('');
});

test('no results can be cleared', async () => {
  mockList((query) => list(query.get('q') ? [] : [movie]));
  open('/movies?q=zzz');
  await userEvent.click(await screen.findByRole('button', { name: 'Clear all filters' }));
  expect(await screen.findByRole('link', { name: 'Night Train' })).toBeInTheDocument();
});

test('a slow earlier answer never replaces a newer one', async () => {
  let finishFirst;
  mockList((query) => (query.get('genre') ? list([{ ...movie, title: 'New result' }]) : new Promise((resolve) => (finishFirst = resolve))));
  open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Genre'), await screen.findByRole('option', { name: 'Drama' }));
  expect(await screen.findByRole('link', { name: 'New result' })).toBeInTheDocument();
  await act(async () => finishFirst(list([{ ...movie, title: 'Old result' }])));
  expect(screen.queryByRole('link', { name: 'Old result' })).not.toBeInTheDocument();
});

test('a server failure is shown with a retry', async () => {
  mockList(() => Promise.reject(httpError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.')));
  open('/movies');
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('a day is sent, kept in the address and can be cleared', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('date'));
    return list([movie]);
  });
  const router = open('/movies?page=2');
  fireEvent.change(await screen.findByLabelText('Showing on'), { target: { value: '2099-01-10' } });
  expect(router.state.location.search).toBe('?date=2099-01-10');
  await waitFor(() => expect(seen.at(-1)).toBe('2099-01-10'));
  fireEvent.change(screen.getByLabelText('Showing on'), { target: { value: '' } });
  expect(router.state.location.search).toBe('');
});

test('the age rating is on the card only when it is known', async () => {
  mockList(() => list([movie, { ...movie, id: 'm2', title: 'Grown Up', certificate: 'A' }]));
  open('/movies');
  expect(await screen.findByText('Grown Up')).toBeInTheDocument();
  expect(screen.getAllByText('Age rating')).toHaveLength(1);
});

test('films of one actor are named and can be widened to all films again', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(Object.fromEntries(query));
    return list([movie]);
  });
  open('/movies?person=Asha+Rao&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Show films with anyone' }));
  await waitFor(() => expect(seen.at(-1)).toEqual({ page: '1' }));
  expect(seen[0]).toEqual({ person: 'Asha Rao', page: '2' });
  expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument();
});

test('an age is sent, and films without a rating are explained', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('age'));
    return list([movie]);
  });
  const router = open('/movies?page=2');
  const field = await screen.findByLabelText('Suitable for');
  expect(screen.queryByText(/without a known age rating/)).not.toBeInTheDocument();
  await userEvent.selectOptions(field, 'Age 7 and over');
  expect(router.state.location.search).toBe('?age=7');
  await waitFor(() => expect(seen.at(-1)).toBe('7'));
  expect(screen.getByText('Films without a known age rating are not listed.')).toBeInTheDocument();
});

test('a length is kept in the address and sent', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('length'));
    return list([movie]);
  });
  const router = open('/movies?genre=Drama');
  await userEvent.selectOptions(await screen.findByLabelText('Length'), 'Up to 2 hours');
  expect(router.state.location.search).toBe('?genre=Drama&length=120');
  await waitFor(() => expect(seen.at(-1)).toBe('120'));
});

test('films can be sorted by rating', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('sort'));
    return list([movie]);
  });
  open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Best rated');
  await waitFor(() => expect(seen.at(-1)).toBe('rating'));
});

test('films are narrowed to a city, which stays in the address', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('city'));
    return list([movie]);
  });
  const router = open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Showing in'), await screen.findByRole('option', { name: 'Puri' }));
  expect(router.state.location.search).toBe('?city=Puri');
  await waitFor(() => expect(seen.at(-1)).toBe('Puri'));
});

test('films are narrowed to a format', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('format'));
    return list([movie]);
  });
  const router = open('/movies?city=Puri&page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Format'), 'IMAX 3D');
  expect(router.state.location.search).toBe('?city=Puri&format=IMAX+3D');
  await waitFor(() => expect(seen.at(-1)).toBe('IMAX 3D'));
});

test('all filters can be cleared while films are listed, and the order stays', async () => {
  mockList(() => list([movie]));
  const router = open('/movies?genre=Drama&city=Puri&sort=title&page=2');
  await screen.findByRole('link', { name: 'Night Train' });
  await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
  expect(router.state.location.search).toBe('?sort=title');
  expect(screen.queryByRole('button', { name: 'Clear all filters' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Movies' })).toHaveFocus();
});

test('titles are suggested after a pause in the typing, and a failure changes nothing', async () => {
  const get = mockList((query) => (query.get('limit') ? list([movie, { ...movie, id: 'm2' }]) : list([])));
  const router = open('/movies');
  const field = await screen.findByLabelText('Movie or actor');
  const titles = () => [...field.list.options].map((option) => option.value);
  await userEvent.type(field, 'nig');
  await waitFor(() => expect(titles()).toEqual(['Night Train']));
  const asked = () => get.mock.calls.map(([url]) => url).filter((url) => url.includes('limit=5'));
  expect(asked()).toEqual(['/movies?q=nig&limit=5']);
  get.mockRejectedValueOnce(httpError(500));
  await userEvent.type(field, 'h');
  await waitFor(() => expect(asked()).toHaveLength(2));
  expect(titles()).toEqual(['Night Train']);
  await userEvent.type(field, '{Enter}');
  await waitFor(() => expect(router.state.location.search).toBe('?q=nigh'));
});

test('films can be sorted by length', async () => {
  mockList(() => list([movie]));
  const router = open('/movies?language=hi');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Shortest first');
  expect(router.state.location.search).toBe('?language=hi&sort=shortest');
});

test('films that end soon are one of the choices', async () => {
  mockList(() => list([movie]));
  const router = open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Last chance, ending within 3 days');
  expect(router.state.location.search).toBe('?section=last-chance');
});

test('one film of all that match is chosen, and a failure is explained', async () => {
  const get = mockApi((url) => {
    if (url.pathname === '/movies/filters') return filters;
    if (url.pathname === '/movies') return url.searchParams.get('limit') === '1' ? list([{ ...movie, id: 'm9' }]) : list([movie], { pages: 3, total: 50 });
    return url.pathname === '/movies/m9' ? { ...movie, id: 'm9' } : { items: [] };
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.999);
  const router = open('/movies?genre=Drama&page=2');
  const button = await screen.findByRole('button', { name: 'Choose a film for me' });
  get.mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  await userEvent.click(button);
  await waitFor(() => expect(router.state.location.pathname).toBe('/movies/m9'));
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=50&genre=Drama&limit=1');
});

test('a single film needs no choice', async () => {
  mockList(() => list([movie]));
  open('/movies');
  expect(await screen.findByText('1 movie')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Choose a film for me' })).not.toBeInTheDocument();
});

test('films are marked as new for 14 days, by the calendar in India', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-14T19:00:00Z') });
  try {
    mockList(() => list([['a', '2027-01-16'], ['b', '2027-01-15'], ['c', '2027-01-02'], ['d', '2027-01-01'], ['e', undefined]].map(([id, releaseDate]) => ({ ...movie, id, title: id, releaseDate }))));
    open('/movies');
    await screen.findByRole('link', { name: 'a' });
    expect(screen.getAllByText('New').map((mark) => mark.closest('article').querySelector('a').textContent)).toEqual(['b', 'c']);
  } finally {
    vi.useRealTimers();
  }
});

test('films can be sorted by what viewers here think', async () => {
  mockList(() => list([movie]));
  const router = open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Best reviewed by viewers');
  expect(router.state.location.search).toBe('?sort=viewers');
});

test('a minimum rating is kept in the address, sent and cleared', async () => {
  const seen = [];
  mockList((query) => {
    seen.push(query.get('rated'));
    return list([movie]);
  });
  const router = open('/movies?sort=title&page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Rating'), '7 and over');
  expect(router.state.location.search).toBe('?sort=title&rated=7');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(seen.at(-1)).toBe('7');
  await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
  expect(router.state.location.search).toBe('?sort=title');
});

test('customers can leave out the films they have seen, and visitors get every film', async () => {
  clerk.state.signedIn = true;
  const get = mockApi((url) => ({ '/movies/filters': filters, '/me': { id: 'u1', role: 'user' } })[url.pathname] ?? list([movie]));
  const router = open('/movies?genre=Drama');
  await userEvent.click(await screen.findByLabelText('Only films I have not seen'));
  expect(router.state.location.search).toBe('?genre=Drama&unseen=true');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&genre=Drama&unseen=true');
  cleanup();
  clerk.reset();
  get.mockClear();
  open('/movies?unseen=true');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByLabelText('Only films I have not seen')).not.toBeInTheDocument();
  expect(get.mock.calls.some(([url]) => url.includes('unseen'))).toBe(false);
});

test('films can begin with those most people want to see', async () => {
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? { genres: [], languages: [], cities: [] } : page([movie])));
  const router = open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Most wanted by others');
  expect(router.state.location.search).toBe('?sort=wanted');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&sort=wanted');
});

test('films are narrowed to the year they came out, offered only with several years', async () => {
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? filters : page([movie])));
  const router = open('/movies?page=2');
  const field = await screen.findByLabelText('Came out in');
  expect([...field.options].map((option) => option.text)).toEqual(['Any year', '2026', '2025']);
  await userEvent.selectOptions(field, '2025');
  expect(router.state.location.search).toBe('?year=2025');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&year=2025');
  await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
  expect(router.state.location.search).toBe('');
  get.mockImplementation(async (url) => ({ data: url === '/movies/filters' ? { ...filters, years: [2026] } : page([movie]) }));
  await act(() => router.navigate('/'));
  await act(() => router.navigate('/movies'));
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByLabelText('Came out in')).not.toBeInTheDocument();
});

test('films showing today or tomorrow in India are one click away', async () => {
  vi.useFakeTimers({ now: new Date('2027-01-31T20:00:00Z'), toFake: ['Date'] });
  try {
    const get = mockApi((url) => (url.pathname === '/movies/filters' ? filters : page([movie])));
    const router = open('/movies?genre=Drama&page=2');
    await userEvent.click(await screen.findByRole('button', { name: 'Showing tomorrow' }));
    expect(router.state.location.search).toBe('?genre=Drama&date=2027-02-02');
    expect(screen.getByLabelText('Showing on')).toHaveValue('2027-02-02');
    expect(screen.getByRole('button', { name: 'Showing tomorrow' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Showing today' }));
    expect(screen.getByRole('button', { name: 'Showing tomorrow' })).toHaveAttribute('aria-pressed', 'false');
    await screen.findByRole('link', { name: 'Night Train' });
    expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&date=2027-02-01&genre=Drama');
  } finally {
    vi.useRealTimers();
  }
});

test('films are narrowed to cinemas with a facility', async () => {
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? filters : page([movie])));
  const router = open('/movies?city=Puri&page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Cinema with'), 'Wheelchair access');
  expect(router.state.location.search).toBe('?city=Puri&facility=wheelchair');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&city=Puri&facility=wheelchair');
});

test('films are narrowed to those with a trailer, and cleared with the other filters', async () => {
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? filters : page([movie])));
  const router = open('/movies?genre=Drama&page=2');
  await userEvent.click(await screen.findByLabelText('Only films with a trailer'));
  expect(router.state.location.search).toBe('?genre=Drama&trailer=true');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&genre=Drama&trailer=true');
  await userEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
  expect(screen.getByLabelText('Only films with a trailer')).not.toBeChecked();
});

test('films are narrowed to subtitles that some show has', async () => {
  let subtitles = ['en', 'hi'];
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? { ...filters, subtitles } : page([movie])));
  const router = open('/movies?city=Puri&page=2');
  const field = await screen.findByLabelText('Subtitles');
  expect([...field.options].map((option) => option.text)).toEqual(['With or without', 'English', 'Hindi']);
  await userEvent.selectOptions(field, 'Hindi');
  expect(router.state.location.search).toBe('?city=Puri&subtitles=hi');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&city=Puri&subtitles=hi');
  cleanup();
  subtitles = [];
  open('/movies');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByLabelText('Subtitles')).not.toBeInTheDocument();
});

test('the list of films can begin with the longest', async () => {
  const get = mockApi((url) => (url.pathname === '/movies/filters' ? filters : page([movie])));
  open('/movies');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Longest first');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(get.mock.calls.map(([url]) => url)).toContain('/movies?page=1&sort=longest');
});
test('a list with choices is shared from its first page', async () => {
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  mockList(() => list([movie], { pages: 3, total: 50 }));
  open('/movies?genre=Drama&city=Puri&sort=rating&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Share this list' }));
  expect(share).toHaveBeenCalledWith({ title: 'Movies', url: `${window.location.origin}/movies?city=Puri&genre=Drama&sort=rating` });
  delete navigator.share;
  cleanup();
  open('/movies');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByRole('button', { name: 'Share this list' })).not.toBeInTheDocument();
});
