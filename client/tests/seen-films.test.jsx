import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const film = { id: 'm1', title: 'Night Train', posterUrl: null, isActive: true, visits: 2, lastSeen: '2027-01-10T20:00:00Z', myRating: 4 };
const mockFilms = (answer) => mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/bookings': page([booking]) })[url.pathname] ?? answer(url));

test('seen films show the visits, the total time and the own rating or a link to rate', async () => {
  mockFilms(() => ({ ...page([film, { ...film, id: 'm2', title: 'Last Reel', visits: 1, myRating: null }, { ...film, id: 'm3', title: 'Gone', isActive: false, myRating: null }]), minutes: 290 }));
  open('/bookings');
  await userEvent.click(await screen.findByRole('link', { name: 'Films you have seen' }));
  expect(await screen.findByText('3 films, 4 h 50 min in the cinema')).toBeInTheDocument();
  // The show began at half past one at night in India.
  expect(screen.getAllByText('Seen 2 times, last on 11 January 2027')).toHaveLength(2);
  expect(screen.getAllByRole('img', { name: '4 out of 5 stars' })).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Write a review of Last Reel' })).toHaveAttribute('href', '/movies/m2#reviews');
  expect(screen.queryByRole('link', { name: /Gone/ })).not.toBeInTheDocument();
});

test('without films there is a way on, and a failure can be retried', async () => {
  let answer = () => Promise.reject(httpError(500, 'X', 'Broken'));
  mockFilms(() => answer());
  open('/films-seen');
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  answer = () => ({ ...page([], 0), minutes: 0 });
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'No films yet' })).toBeInTheDocument();
});

test('films without a rating are listed apart, and none left is said', async () => {
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    return url.searchParams.get('show') === 'unrated' ? { ...page([], 0), minutes: 0 } : { ...page([film]), minutes: 125 };
  });
  const router = open('/films-seen');
  await screen.findByText('1 film, 2 h 5 min in the cinema');
  const field = screen.getByLabelText('Only films I have not rated');
  await userEvent.click(field);
  expect(router.state.location.search).toBe('?show=unrated');
  expect(await screen.findByRole('heading', { name: 'Nothing left to rate' })).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/me/films?show=unrated&page=1');
  await userEvent.click(screen.getByLabelText('Only films I have not rated'));
  expect(await screen.findByRole('heading', { name: 'Night Train' })).toBeInTheDocument();
});

test('films are sorted by the own rating, which makes no sense for those without one', async () => {
  const get = mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { ...page([film]), minutes: 125 }));
  const router = open('/films-seen');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'My best rated first');
  expect(router.state.location.search).toBe('?sort=rating');
  await screen.findByRole('heading', { name: 'Night Train' });
  expect(get.mock.lastCall[0]).toBe('/me/films?sort=rating&page=1');
  await userEvent.click(screen.getByLabelText('Only films I have not rated'));
  expect(router.state.location.search).toBe('?show=unrated');
  expect(screen.queryByLabelText('Sort by')).not.toBeInTheDocument();
});

test('the own review is shown as plain text and can be changed while the film is on the site', async () => {
  mockFilms(() => ({ ...page([{ ...film, myReview: 'So <b>quiet</b>' }, { ...film, id: 'm3', title: 'Gone', isActive: false, myReview: 'Loved it' }]), minutes: 250 }));
  open('/films-seen');
  expect(await screen.findByText('So <b>quiet</b>')).toBeInTheDocument();
  expect(screen.getByText('Loved it')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Change your review of Night Train' })).toHaveAttribute('href', '/movies/m1#reviews');
  expect(screen.queryByRole('link', { name: /Gone/ })).not.toBeInTheDocument();
});

test('seen films are searched by title from the first page, and nothing found is said', async () => {
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    return url.searchParams.get('q') ? { ...page([], 0), minutes: 0 } : { ...page([film]), minutes: 125 };
  });
  const router = open('/films-seen?sort=rating&page=2');
  await userEvent.type(await screen.findByLabelText('Title'), 'moon{Enter}');
  expect(router.state.location.search).toBe('?sort=rating&q=moon');
  expect(await screen.findByText('None of these films has this in its title.')).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/me/films?sort=rating&q=moon&page=1');
  expect(screen.queryByRole('heading', { name: 'No films yet' })).not.toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText('Title'));
  await userEvent.type(screen.getByLabelText('Title'), '{Enter}');
  expect(await screen.findByText('1 film, 2 h 5 min in the cinema')).toBeInTheDocument();
});

test('the genre and cinema chosen most are shown, each only when there is one', async () => {
  let habits = { genre: 'Drama', cinema: 'Regal, Cuttack' };
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/me/habits': habits })[url.pathname] ?? { ...page([film]), minutes: 125 });
  open('/films-seen');
  expect((await screen.findByText('Genre you see most')).parentElement).toHaveTextContent('Drama');
  expect(screen.getByText('Cinema you go to most').parentElement).toHaveTextContent('Regal, Cuttack');
  cleanup();
  habits = { genre: null, cinema: 'Regal, Cuttack' };
  open('/films-seen');
  expect(await screen.findByText('Regal, Cuttack')).toBeInTheDocument();
  expect(screen.queryByText('Genre you see most')).not.toBeInTheDocument();
});

test('films are narrowed to a year, which stays with the other choices', async () => {
  let years = ['2027', '2026'];
  const get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/me/habits') return { genre: null, cinema: null, years };
    return url.searchParams.get('show') ? { ...page([], 0), minutes: 0 } : { ...page([film]), minutes: 125 };
  });
  const router = open('/films-seen?page=2');
  const field = await screen.findByLabelText('Seen in');
  expect([...field.options].map((option) => option.text)).toEqual(['Any year', '2027', '2026']);
  await userEvent.selectOptions(field, '2026');
  expect(router.state.location.search).toBe('?year=2026');
  expect(await screen.findByText('1 film, 2 h 5 min in the cinema in 2026')).toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Only films I have not rated'));
  expect(await screen.findByText('You have no film left to rate from 2026.')).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/me/films?show=unrated&year=2026&page=1');
  cleanup();
  // One year alone is not a choice.
  years = ['2027'];
  open('/films-seen');
  expect(await screen.findByText('1 film, 2 h 5 min in the cinema')).toBeInTheDocument();
  expect(screen.queryByLabelText('Seen in')).not.toBeInTheDocument();
});

test('a year without films from an old link is explained and can be left', async () => {
  mockFilms(() => ({ ...page([], 0), minutes: 0 }));
  const router = open('/films-seen?year=2020');
  expect(await screen.findByText('You saw no films in 2020.')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Seen in'), 'Any year');
  expect(router.state.location.search).toBe('');
});

test('films seen most often can come first', async () => {
  const get = mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { ...page([film]), minutes: 125 }));
  open('/films-seen');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Seen most often first');
  await screen.findByRole('heading', { name: 'Night Train' });
  expect(get.mock.lastCall[0]).toBe('/me/films?sort=visits&page=1');
});

test('what was paid is said for all films, but not for a search', async () => {
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { ...page([film]), minutes: 125, spent: 80050 }));
  open('/films-seen');
  expect(await screen.findByText('You paid ₹800.50 for tickets and snacks')).toBeInTheDocument();
  cleanup();
  open('/films-seen?q=train');
  await screen.findByRole('heading', { name: 'Night Train' });
  expect(screen.queryByText(/^You paid/)).not.toBeInTheDocument();
});

test('a film is rated in the list, a failure can be tried again, and a text written meanwhile is kept', async () => {
  const unrated = { ...film, myRating: null, myReview: null };
  let written = null;
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname.endsWith('/review')) return { review: written };
    return { ...page([unrated, { ...unrated, id: 'm2', title: 'Last Reel' }, { ...unrated, id: 'm3', title: 'Gone', isActive: false }]), minutes: 375 };
  });
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken')).mockImplementation(async (url, body) => ({ data: { review: { id: 'r1', ...body } } }));
  open('/films-seen');
  const picker = within(await screen.findByRole('group', { name: 'Your rating of Last Reel' }));
  expect(screen.queryByRole('group', { name: /Gone/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Save rating/ })).not.toBeInTheDocument();
  await userEvent.click(picker.getByRole('radio', { name: '4 stars' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save rating of Last Reel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  written = { id: 'r1', rating: 2, text: 'Too <b>loud</b>', spoiler: true };
  await userEvent.click(screen.getByRole('button', { name: 'Save rating of Last Reel' }));
  expect(await screen.findByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
  expect(put.mock.calls).toEqual([
    ['/movies/m2/review', { rating: 4, text: '', spoiler: false }],
    ['/movies/m2/review', { rating: 4, text: 'Too <b>loud</b>', spoiler: true }],
  ]);
  expect(screen.getByText('Too <b>loud</b>')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Last Reel' })).toHaveFocus();
  // The other film still waits for its stars.
  expect(screen.getByRole('group', { name: 'Your rating of Night Train' })).toBeInTheDocument();
});

test('the own review comes with the reply of the cinema and its helpful votes', async () => {
  const rated = { ...film, myReview: 'So quiet', reply: 'Thank <b>you</b>', helpful: 2 };
  mockFilms(() => ({ ...page([rated, { ...film, id: 'm2', title: 'Last Reel', reply: null, helpful: 1 }, { ...film, id: 'm3', title: 'Paper Moons', reply: null, helpful: 0 }]), minutes: 375 }));
  open('/films-seen');
  expect(await screen.findByText('Thank <b>you</b>')).toBeInTheDocument();
  expect(screen.getAllByText('Reply from the cinema')).toHaveLength(1);
  expect(screen.getAllByText(/found your review helpful/).map((line) => line.textContent)).toEqual(['2 people found your review helpful', '1 person found your review helpful']);
});

test('what promo codes saved is said beside what was paid', async () => {
  mockFilms(() => ({ ...page([film]), minutes: 125, spent: 80050, saved: 20000 }));
  open('/films-seen');
  expect(await screen.findByText('You paid ₹800.50 for tickets and snacks, and promo codes saved you ₹200')).toBeInTheDocument();
});

test('the films of each genre are counted when there are several genres', async () => {
  let genres = [{ name: 'Drama', films: 5 }, { name: 'Thriller', films: 2 }];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/me/habits': { genre: null, cinema: null, genres, years: [] } })[url.pathname] ?? { ...page([film]), minutes: 125 });
  open('/films-seen');
  expect(await screen.findByText('Drama 5, Thriller 2')).toBeInTheDocument();
  cleanup();
  genres = genres.slice(1);
  open('/films-seen');
  await screen.findByRole('link', { name: 'Night Train' });
  expect(screen.queryByText('Films by genre')).not.toBeInTheDocument();
});
test('the stars given on average are shown once there are several ratings', async () => {
  let averageRating = 11 / 3;
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/me/habits': { averageRating, genre: null, cinema: 'Regal, Cuttack', genres: [], years: [] } })[url.pathname] ?? { ...page([film]), minutes: 125 });
  open('/films-seen');
  expect((await screen.findByText('Stars you give on average')).parentElement).toHaveTextContent('3.7 out of 5');
  cleanup();
  averageRating = null;
  open('/films-seen');
  await screen.findByText('Regal, Cuttack');
  expect(screen.queryByText('Stars you give on average')).not.toBeInTheDocument();
});
test('a film says at which cinema it was seen last', async () => {
  mockFilms(() => ({ ...page([{ ...film, lastCinema: 'Palace, Puri' }]), minutes: 125 }));
  open('/films-seen');
  expect(await screen.findByText('Seen 2 times, last on 11 January 2027 at Palace, Puri')).toBeInTheDocument();
});
test('every page of the open list is downloaded as a spreadsheet, after a failed try', async () => {
  let broken = false;
  const second = { ...film, id: 'm2', title: '=Rain, again', visits: 1, lastCinema: 'Palace, Puri', myRating: null };
  mockFilms((url) => {
    if (broken) throw httpError(500, 'X', 'Broken');
    return { ...page(url.searchParams.get('page') === '2' ? [second] : [{ ...film, myReview: 'So "good" again' }], 2), minutes: 125 };
  });
  open('/films-seen?year=2027&page=2');
  const button = await screen.findByRole('button', { name: 'Download these films as spreadsheet' });
  broken = true;
  await userEvent.click(button);
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  expect(saveFile).not.toHaveBeenCalled();
  broken = false;
  api.get.mockClear();
  await userEvent.click(button);
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(['/me/films?year=2027&page=1', '/me/films?year=2027&page=2']);
  expect(saveFile).toHaveBeenCalledWith('films-seen.csv', 'text/csv', '\uFEFFFilm,Times seen,Seen last,Cinema,My stars,My review\r\nNight Train,2,2027-01-11 01:30,,4,"So ""good"" again"\r\n"\'=Rain, again",1,2027-01-11 01:30,"Palace, Puri",,\r\n');
});
test('a film that is still showing can be seen again', async () => {
  mockFilms(() => ({ ...page([{ ...film, canBook: true }, { ...film, id: 'm2', title: 'Last Reel', canBook: false }]), minutes: 250 }));
  open('/films-seen');
  expect(await screen.findByRole('link', { name: /^See it again/ })).toHaveAttribute('href', '/movies/m1');
});
test('the stars given are shared with a link to the film, never the text, while the film has a page', async () => {
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  mockFilms(() => ({ ...page([{ ...film, myReview: 'The driver did it' }, { ...film, id: 'm2', title: 'Last Reel', myRating: null }, { ...film, id: 'm3', title: 'Gone', isActive: false }]), minutes: 290 }));
  open('/films-seen');
  await screen.findByText('The driver did it');
  expect(screen.getAllByRole('button', { name: /^Share your rating/ })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Share your rating of Night Train' }));
  expect(share).toHaveBeenCalledWith({ title: 'Night Train', text: 'I gave Night Train 4 out of 5 stars.', url: `${window.location.origin}/movies/m1` });
  delete navigator.share;
});
