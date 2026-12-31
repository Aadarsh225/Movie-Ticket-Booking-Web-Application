import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { formatReleaseDate, formatRuntime } from '../src/lib/format.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockApi, movie, open, page, show } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

const noReviews = { items: [], page: 1, pages: 0, total: 0, average: null };
const mockMovie = (details, shows = [], similar = []) =>
  mockApi((url) => {
    if (url.pathname.endsWith('/reviews')) return noReviews;
    if (url.pathname.endsWith('/similar')) return { items: similar };
    return url.pathname.endsWith('/shows') ? { items: shows } : details;
  });

test('details show every fact, the cast and the trailer', async () => {
  mockMovie({ ...movie, trailerUrl: 'https://video.example/t', cast: [{ name: 'Asha Rao', character: 'Driver', imageUrl: null }] });
  open('/movies/m1');
  expect(screen.getByText('Loading the movie')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { level: 1, name: 'Night Train' })).toBeInTheDocument();
  for (const text of ['1 December 2026', '2 h 5 min', 'Hindi', 'Asha Rao', 'Driver', 'Rated 7.8 out of 10']) {
    expect(screen.getByText(text)).toBeInTheDocument();
  }
  expect(screen.getByRole('link', { name: /trailer/ })).toHaveAttribute('href', 'https://video.example/t');
  expect(screen.getByText('Genre').parentElement).toHaveTextContent('GenreDrama, Thriller');
  expect(screen.getByRole('link', { name: 'Thriller' })).toHaveAttribute('href', '/movies?genre=Thriller');
  expect(screen.getByRole('link', { name: 'Hindi' })).toHaveAttribute('href', '/movies?language=hi');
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
  const links = () => within(section).getAllByRole('link', { name: /from/ }).map((link) => link.getAttribute('href'));
  expect(await within(section).findByRole('button', { name: 'Sun, 10 Jan' })).toHaveAttribute('aria-pressed', 'true');
  expect(links()).toEqual(['/shows/evening']);

  await userEvent.click(within(section).getByRole('button', { name: /^Mon, 11 Jan/ }));
  expect(links()).toEqual(['/shows/midnight', '/shows/elsewhere']);
  expect(within(section).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Regal', 'Lighthouse']);
  expect(within(section).getByRole('link', { name: /12:15\sam.*Screen 1, 3D, Hindi, English subtitles, from ₹200/i })).toBeInTheDocument();
});

test('Book tickets moves to the showtimes, even when none are open', async () => {
  Element.prototype.scrollIntoView = vi.fn();
  mockMovie(movie);
  open('/movies/m1');
  await userEvent.click(await screen.findByRole('button', { name: 'Book tickets' }));
  expect(screen.getByRole('region', { name: 'Showtimes' })).toHaveFocus();
  expect(await screen.findByText(/No showtimes are open/)).toBeInTheDocument();
});

test('the chosen city is remembered, and a film not showing there says so', async () => {
  const inCity = (id, city) => ({ ...show, id, cinema: { ...show.cinema, id: city, name: `${city} Regal`, city } });
  const cinemas = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
  mockMovie(movie, [inCity('one', 'Puri'), inCity('two', 'Cuttack')]);
  open('/movies/m1');
  const field = await screen.findByLabelText('City');
  expect(within(field).getAllByRole('option').map((option) => option.textContent)).toEqual(['All cities', 'Cuttack', 'Puri']);
  expect(cinemas()).toEqual(['Puri Regal', 'Cuttack Regal']);
  await userEvent.selectOptions(field, 'Cuttack');
  expect(cinemas()).toEqual(['Cuttack Regal']);

  cleanup();
  mockMovie(movie, [inCity('one', 'Puri')]);
  open('/movies/m1');
  expect(await screen.findByText(/no showtimes in Cuttack/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'All cities');
  expect(cinemas()).toEqual(['Puri Regal']);
  expect(screen.getByLabelText('City')).toHaveFocus();

  cleanup();
  open('/movies/m1');
  await screen.findByRole('heading', { level: 3 });
  // Everything is in one city, so there is nothing to choose.
  expect(screen.queryByLabelText('City')).not.toBeInTheDocument();
});

test('the city filter works when the browser blocks storage', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  mockMovie(movie, [show, { ...show, id: 'two', cinema: { ...show.cinema, id: 'k2', city: 'Puri' } }]);
  open('/movies/m1');
  await userEvent.selectOptions(await screen.findByLabelText('City'), 'Puri');
  expect(screen.getByLabelText('City')).toHaveValue('Puri');
});

test('similar movies are offered, and their failure leaves the page intact', async () => {
  const get = mockMovie(movie, [], [{ ...movie, id: 'm2', title: 'Paper Moons' }]);
  open('/movies/m1');
  const section = await screen.findByRole('region', { name: 'Similar movies' });
  expect(within(section).getByRole('link', { name: 'Paper Moons' })).toHaveAttribute('href', '/movies/m2');

  cleanup();
  const answer = get.getMockImplementation();
  get.mockImplementation((url) => (url.endsWith('/similar') ? Promise.reject(httpError(500)) : answer(url)));
  open('/movies/m1');
  expect(await screen.findByText('Nobody has reviewed this film yet.')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Similar movies' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('showtimes are narrowed by language and format, and a pair that does not exist is explained', async () => {
  const version = (id, language, format, city = 'Puri') => ({ ...show, id, language, format, cinema: { ...show.cinema, id: city, city } });
  mockMovie(movie, [version('a', 'hi', '2D'), version('b', 'hi', '3D'), version('c', 'or', '2D'), version('d', 'hi', '2D', 'Cuttack')]);
  localStorage.clear();
  open('/movies/m1');
  const links = () => screen.queryAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const language = await screen.findByLabelText('Language');
  expect(within(language).getAllByRole('option').map((option) => option.textContent)).toEqual(['Any language', 'Hindi', 'Odia']);
  await userEvent.selectOptions(language, 'Odia');
  expect(links()).toEqual(['c']);
  await userEvent.selectOptions(screen.getByLabelText('Format'), '3D');
  expect(links()).toEqual([]);
  expect(screen.getByText(/No showtime matches all of these choices/)).toBeInTheDocument();
  await userEvent.selectOptions(language, 'Hindi');
  expect(links()).toEqual(['b']);

  // Cuttack has one version only, so there is nothing to choose and nothing stays hidden.
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Cuttack');
  expect(links()).toEqual(['d']);
  expect(screen.queryByLabelText('Language')).not.toBeInTheDocument();
  localStorage.clear();
});

test('showtimes are narrowed by the time of day in the cinema', async () => {
  const at = (id, time) => ({ ...show, id, startsAt: new Date(`2027-01-10T${time}:00+05:30`).toISOString() });
  mockMovie(movie, [at('a', '21:00'), at('b', '11:59'), at('c', '12:00'), at('d', '04:59'), at('e', '20:59')]);
  open('/movies/m1');
  const links = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const field = await screen.findByLabelText('Time of day');
  expect(within(field).getAllByRole('option').map((option) => option.textContent)).toEqual(['Any time', 'Morning, before 12', 'Afternoon, 12 to 5', 'Evening, 5 to 9', 'Night, after 9']);
  for (const [value, expected] of [['morning', ['b']], ['afternoon', ['c']], ['evening', ['e']], ['night', ['a', 'd']]]) {
    await userEvent.selectOptions(field, value);
    expect(links()).toEqual(expected);
  }
});

test('a customer is reminded of paid tickets for this film only', async () => {
  clerk.state.signedIn = true;
  const paid = { ...booking, movieId: 'm1', status: 'confirmed' };
  const bookings = [paid, { ...paid, id: 'b2', status: 'pending' }, { ...paid, id: 'b3', movieId: 'm2' }];
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/bookings') return page(bookings);
    if (url.pathname === '/movies/m1') return movie;
    if (url.pathname.endsWith('/review')) return { review: null, canReview: false, voted: [] };
    return url.pathname.endsWith('/reviews') ? noReviews : { items: [] };
  });
  open('/movies/m1');
  const links = within(await screen.findByRole('region', { name: 'Your tickets for this film' })).getAllByRole('link');
  expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([[expect.stringMatching(/6:30\spm, Regal$/), '/bookings/b1']]);
});

test('showtimes are narrowed to those with enough free seats, but only when some are nearly full', async () => {
  const withFree = (id, free) => ({ ...show, id, takenSeats: show.seatCount - free });
  mockMovie(movie, [withFree('a', 3), withFree('b', 4), withFree('c', 0), withFree('d', 50)]);
  open('/movies/m1');
  const links = () => screen.queryAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const field = await screen.findByLabelText('Free seats');
  expect(links()).toEqual(['a', 'b', 'c', 'd']);
  await userEvent.selectOptions(field, 'At least 4');
  expect(links()).toEqual(['b', 'd']);
  await userEvent.selectOptions(field, 'Any number');
  expect(links()).toHaveLength(4);
  cleanup();
  mockMovie(movie, [withFree('d', 10)]);
  open('/movies/m1');
  await screen.findByRole('heading', { level: 3 });
  expect(screen.queryByLabelText('Free seats')).not.toBeInTheDocument();
});

test('showtimes are narrowed by subtitles, also to those without', async () => {
  mockMovie(movie, [show, { ...show, id: 's2', subtitles: null }, { ...show, id: 's3', subtitles: 'or' }]);
  open('/movies/m1');
  const field = await screen.findByLabelText('Subtitles');
  const links = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href'));
  expect([...field.options].map((option) => option.text).sort()).toEqual(['English', 'No subtitles', 'Odia', 'With or without']);
  await userEvent.selectOptions(field, 'No subtitles');
  expect(links()).toEqual(['/shows/s2']);
  await userEvent.selectOptions(field, 'Odia');
  expect(links()).toEqual(['/shows/s3']);
  cleanup();
  mockMovie(movie, [show]);
  open('/movies/m1');
  await screen.findByRole('heading', { level: 3 });
  expect(screen.queryByLabelText('Subtitles')).not.toBeInTheDocument();
});

test('the showtimes are summed up for the chosen city, without prices of sold-out shows', async () => {
  const puri = { ...show.cinema, id: 'k2', city: 'Puri' };
  mockMovie(movie, [
    { ...show, id: 'a' },
    { ...show, id: 'b', takenSeats: 100, prices: { standard: 9900, premium: 9900, recliner: 9900 } },
    { ...show, id: 'c', cinema: puri, prices: { standard: 15050, premium: 20000, recliner: 30000 } },
    { ...show, id: 'd', cinema: { ...puri, id: 'k3', city: 'Konark' }, takenSeats: 100 },
  ]);
  open('/movies/m1');
  expect(await screen.findByText(/^4 showtimes at 3 cinemas, tickets from ₹150.50/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Bhubaneswar');
  expect(screen.getByText(/^2 showtimes at 1 cinema, tickets from ₹200/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Konark');
  expect(screen.getByText('1 showtime at 1 cinema, all sold out')).toBeInTheDocument();
});

test('showtimes are narrowed to a price, when the prices differ in the chosen city', async () => {
  const priced = (id, standard, city = 'Puri') => ({ ...show, id, prices: { standard, premium: standard + 10000, recliner: standard + 20000 }, cinema: { ...show.cinema, id: city, city } });
  mockMovie(movie, [priced('a', 25000), priced('b', 9950), priced('c', 15000), priced('d', 40000, 'Cuttack')]);
  localStorage.clear();
  open('/movies/m1');
  const links = () => screen.getAllByRole('link', { name: /from ₹/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const field = await screen.findByLabelText('Cheapest seat');
  expect([...field.options].map((option) => option.text)).toEqual(['Any price', '₹99.50 or less', '₹150 or less', '₹250 or less']);
  await userEvent.selectOptions(field, '₹150 or less');
  expect(links()).toEqual(['b', 'c']);
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Cuttack');
  expect(links()).toEqual(['d']);
  expect(screen.queryByLabelText('Cheapest seat')).not.toBeInTheDocument();
  localStorage.clear();
});

test('the last showtime in the chosen city is named, unless there is only one', async () => {
  mockMovie(movie, [show, { ...show, id: 'b', startsAt: '2027-01-11T05:00:00.000Z' }, { ...show, id: 'c', startsAt: '2027-01-12T20:00:00.000Z', cinema: { ...show.cinema, id: 'k2', city: 'Puri' } }]);
  localStorage.clear();
  open('/movies/m1');
  // Half past one at night on Wednesday in India.
  expect(await screen.findByText(/^The last one so far is on Wed, 13 Jan, 1:30\sam$/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Bhubaneswar');
  expect(screen.getByText(/^The last one so far is on Mon, 11 Jan, 10:30\sam$/)).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('City'), 'Puri');
  expect(screen.queryByText(/^The last one so far/)).not.toBeInTheDocument();
  localStorage.clear();
});

test('every choice for the showtimes is cleared at once, and only offered when there is one', async () => {
  mockMovie(movie, [show, { ...show, id: 'b', format: '2D', language: 'en' }, { ...show, id: 'c', takenSeats: 97 }]);
  localStorage.clear();
  open('/movies/m1');
  const format = await screen.findByLabelText('Format');
  expect(screen.queryByRole('button', { name: 'Clear these choices' })).not.toBeInTheDocument();
  await userEvent.selectOptions(format, '3D');
  await userEvent.selectOptions(screen.getByLabelText('Language'), 'English');
  await userEvent.selectOptions(screen.getByLabelText('Free seats'), 'At least 4');
  expect(screen.getByText(/^No showtime matches all of these choices/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(screen.getAllByRole('link', { name: /from ₹/ })).toHaveLength(3);
  for (const label of ['Format', 'Language', 'Free seats']) expect(screen.getByLabelText(label)).toHaveValue('');
  expect(screen.queryByRole('button', { name: 'Clear these choices' })).not.toBeInTheDocument();
  expect(document.activeElement).toBe(screen.getByLabelText('Language'));
});

test('a film that is not out yet says in how many days, by the calendar in India', async () => {
  // Still 9 January in London, but already the 10th in India.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-09T19:00:00Z') });
  const facts = async (releaseDate) => {
    cleanup();
    mockMovie({ ...movie, releaseDate });
    open('/movies/m1');
    return (await screen.findByText(/^(Released|Comes out)$/)).parentElement.textContent;
  };
  expect(await facts('2027-01-12')).toBe('Comes out12 January 2027 (in 2 days)');
  expect(await facts('2027-01-11')).toBe('Comes out11 January 2027 (tomorrow)');
  expect(await facts('2027-01-10')).toBe('Released10 January 2027');
  expect(await screen.findByText(/you get an email when booking opens/)).toBeInTheDocument();
  vi.useRealTimers();
});

test('a film says how many people saved it, but not when it is only one', async () => {
  mockMovie({ ...movie, savedBy: 12 });
  open('/movies/m1');
  expect((await screen.findByText('On the watchlist of')).nextSibling).toHaveTextContent('12 people');
  cleanup();
  mockMovie({ ...movie, savedBy: 1 });
  open('/movies/m1');
  await screen.findByRole('heading', { level: 1, name: 'Night Train' });
  expect(screen.queryByText('On the watchlist of')).not.toBeInTheDocument();
});

test('what viewers here think leads to their reviews, and is left out without any', async () => {
  mockMovie({ ...movie, stars: 4.25, reviewCount: 8 });
  Element.prototype.scrollIntoView = vi.fn();
  const router = open('/movies/m1');
  await userEvent.click(await screen.findByRole('link', { name: 'Viewers here: 4.3 out of 5 from 8 reviews' }));
  expect([router.state.location.pathname, router.state.location.hash]).toEqual(['/movies/m1', '#reviews']);
  cleanup();
  mockMovie({ ...movie, stars: 5, reviewCount: 1 });
  open('/movies/m1');
  expect(await screen.findByRole('link', { name: 'Viewers here: 5.0 out of 5 from 1 review' })).toBeInTheDocument();
  cleanup();
  mockMovie({ ...movie, stars: null, reviewCount: 0 });
  open('/movies/m1');
  await screen.findByRole('heading', { level: 1, name: 'Night Train' });
  expect(screen.queryByRole('link', { name: /^Viewers here/ })).not.toBeInTheDocument();
});

test('what others who saw the film also saw is offered, and left out without any', async () => {
  const get = mockMovie(movie);
  const answer = get.getMockImplementation();
  get.mockImplementation((url) => (url === '/movies/m1/also-seen' ? Promise.resolve({ data: { items: [{ ...movie, id: 'm2', title: 'Paper Moons' }] } }) : answer(url)));
  open('/movies/m1');
  const section = await screen.findByRole('region', { name: 'People who saw this also saw' });
  expect(within(section).getByRole('link', { name: 'Paper Moons' })).toHaveAttribute('href', '/movies/m2');
  expect(screen.queryByRole('region', { name: 'Similar movies' })).not.toBeInTheDocument();
  cleanup();
  mockMovie(movie);
  open('/movies/m1');
  expect(await screen.findByText('Nobody has reviewed this film yet.')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'People who saw this also saw' })).not.toBeInTheDocument();
});

test('showtimes are narrowed to those that are over by an hour in India, also around midnight', async () => {
  const at = (id, start, end) => ({ ...show, id, startsAt: new Date(`${start}:00+05:30`).toISOString(), endsAt: new Date(`${end}:00+05:30`).toISOString() });
  mockMovie(movie, [at('a', '2027-01-10T10:00', '2027-01-10T12:05'), at('b', '2027-01-10T18:55', '2027-01-10T21:00'), at('c', '2027-01-10T21:55', '2027-01-11T00:00'), at('d', '2027-01-10T22:30', '2027-01-11T00:35'), at('e', '2027-01-11T00:15', '2027-01-11T02:20')]);
  open('/movies/m1');
  const links = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const field = await screen.findByLabelText('Over by');
  expect([...field.options].map((option) => option.text)).toEqual(['Any hour', '6 pm', '8 pm', '9 pm', '10 pm', '11 pm', 'midnight']);
  for (const [hour, expected] of [['8 pm', ['a']], ['9 pm', ['a', 'b']], ['midnight', ['a', 'b', 'c']]]) {
    await userEvent.selectOptions(field, hour);
    expect(links()).toEqual(expected);
  }
  // The show at a quarter past midnight is listed under the next day, and is over long after midnight.
  const nextDay = { name: 'Mon, 11 Jan' };
  expect(screen.queryByRole('button', nextDay)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(links()).toEqual(['a', 'b', 'c', 'd']);
  await userEvent.click(screen.getByRole('button', nextDay));
  expect(links()).toEqual(['e']);
  cleanup();
  mockMovie(movie, [at('a', '2027-01-10T10:00', '2027-01-10T12:05'), at('b', '2027-01-11T10:00', '2027-01-11T12:05')]);
  open('/movies/m1');
  await screen.findByRole('heading', { level: 3 });
  expect(screen.queryByLabelText('Over by')).not.toBeInTheDocument();
});

test('showtimes are narrowed to those with a free wheelchair space, offered only when it makes a difference', async () => {
  mockMovie(movie, [{ ...show, id: 'a', freeWheelchairSpaces: 2 }, { ...show, id: 'b', freeWheelchairSpaces: 0 }]);
  open('/movies/m1');
  const links = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  const field = await screen.findByLabelText('With a free wheelchair space');
  await userEvent.click(field);
  expect(links()).toEqual(['a']);
  // Nothing else can be chosen here, so the focus goes to this field.
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(links()).toEqual(['a', 'b']);
  expect(field).not.toBeChecked();
  expect(field).toHaveFocus();
  for (const spaces of [0, 2]) {
    cleanup();
    mockMovie(movie, [{ ...show, freeWheelchairSpaces: spaces }]);
    open('/movies/m1');
    await screen.findByRole('heading', { level: 3 });
    expect(screen.queryByLabelText('With a free wheelchair space')).not.toBeInTheDocument();
  }
});

test('showtimes that are sold out can be left out', async () => {
  const withFree = (id, free) => ({ ...show, id, takenSeats: show.seatCount - free });
  mockMovie(movie, [withFree('a', 0), withFree('b', 1), withFree('c', 50)]);
  open('/movies/m1');
  const links = () => screen.getAllByRole('link', { name: /from ₹200/ }).map((link) => link.getAttribute('href').at(-1)).sort();
  await userEvent.selectOptions(await screen.findByLabelText('Free seats'), 'Not sold out');
  expect(links()).toEqual(['b', 'c']);
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(links()).toEqual(['a', 'b', 'c']);
});

test('the lowest price of the day is marked at every cinema, but not when sold out or all the same', async () => {
  const costs = (id, standard, values) => ({ ...show, id, prices: { ...show.prices, standard }, ...values });
  const palace = { ...show.cinema, id: 'c9', name: 'Palace' };
  mockMovie(movie, [costs('a', 20000), costs('b', 15000, { cinema: palace }), costs('c', 9000, { takenSeats: show.seatCount })]);
  open('/movies/m1');
  const mark = await screen.findByText('Lowest price');
  expect(mark.closest('a')).toHaveAttribute('href', '/shows/b');
  cleanup();
  mockMovie(movie, [costs('a', 20000), costs('b', 20000, { cinema: palace })]);
  open('/movies/m1');
  expect((await screen.findAllByRole('link', { name: /from ₹200/ })).length).toBe(2);
  expect(screen.queryByText('Lowest price')).not.toBeInTheDocument();
});
test('showtimes are narrowed to the weekend in India, offered only when it leaves some out', async () => {
  // Friday evening, half past midnight on Saturday, Sunday evening and half past midnight on Monday.
  const starts = ['2027-01-08T13:00:00.000Z', '2027-01-08T19:00:00.000Z', '2027-01-10T13:00:00.000Z', '2027-01-10T19:00:00.000Z'];
  mockMovie(movie, starts.map((startsAt, index) => ({ ...show, id: `s${index}`, startsAt })));
  open('/movies/m1');
  const days = () => within(screen.getByRole('group', { name: 'Choose a date' })).getAllByRole('button').map((button) => button.textContent.slice(0, 3));
  await userEvent.click(await screen.findByLabelText('Only at the weekend'));
  expect(days()).toEqual(['Sat', 'Sun']);
  await userEvent.click(screen.getByRole('button', { name: 'Clear these choices' }));
  expect(days()).toEqual(['Fri', 'Sat', 'Sun', 'Mon']);
  for (const startsAt of [starts[0], starts[2]]) {
    cleanup();
    mockMovie(movie, [{ ...show, startsAt }]);
    open('/movies/m1');
    await screen.findByRole('group', { name: 'Choose a date' });
    expect(screen.queryByLabelText('Only at the weekend')).not.toBeInTheDocument();
  }
});
test('the next show leads to its seats, and is left out without any', async () => {
  mockMovie({ ...movie, nextShow: { id: 's7', startsAt: '2027-01-10T13:00:00Z', cinema: 'Palace', city: 'Puri' } });
  open('/movies/m1');
  expect(await screen.findByRole('link', { name: 'Next show Sun, 10 Jan, 6:30 pm, at Palace, Puri' })).toHaveAttribute('href', '/shows/s7');
  cleanup();
  mockMovie({ ...movie, nextShow: null });
  open('/movies/m1');
  await screen.findByRole('heading', { level: 1, name: 'Night Train' });
  expect(screen.queryByRole('link', { name: /^Next show/ })).not.toBeInTheDocument();
});
