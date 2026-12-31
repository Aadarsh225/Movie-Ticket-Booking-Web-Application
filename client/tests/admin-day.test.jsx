import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clerk } from './clerk-mock.jsx';
import { adminShow, mockAdminApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const at = (time, day = 10) => new Date(`2027-01-${day}T${time}:00+05:30`).toISOString();
const cinema = { id: 'k1', name: 'Regal', city: 'Cuttack' };
const plan = {
  items: [
    {
      id: 'c1',
      name: 'Screen 1',
      cinema,
      shows: [
        { ...adminShow, id: 's0', movie: { id: 'm0', title: 'Late Show' }, startsAt: at('23:00', '09'), endsAt: at('01:00') },
        { ...adminShow, startsAt: at('18:30'), endsAt: at('20:00') },
      ],
    },
    { id: 'c2', name: 'Screen 2', cinema, shows: [] },
  ],
};

test('shows stand at their time, and the days can be stepped through', async () => {
  const get = mockAdminApi((url) => (url.searchParams.get('date') === '2027-01-10' ? plan : { items: [] }));
  const router = open('/admin/day?date=2027-01-10');
  const [late, evening] = within(await screen.findByRole('region', { name: 'Day plan' })).getAllByRole('listitem');
  // Midnight to 8 pm is 20 hours; the late show is cut off at midnight.
  expect(late).toHaveStyle({ left: '0%', width: '5%' });
  expect(evening).toHaveStyle({ left: '92.5%', width: '7.5%' });
  expect(evening).toHaveTextContent('6:30 pm to 8:00 pm, 3D, Hindi, English subtitles, 23 of 126 sold');
  expect(within(late).getByRole('link', { name: /^Late Show/ })).toHaveAttribute('href', '/admin/shows/s0/door');
  expect(screen.getByText('No showtimes')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Day after' }));
  expect(await screen.findByText('No showtimes on this day')).toBeInTheDocument();
  expect(router.state.location.search).toBe('?date=2027-01-11');
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/shows/day?date=2027-01-11');
  expect(screen.getByRole('link', { name: 'Change showtimes' })).toHaveAttribute('href', '/admin/shows?date=2027-01-11');
});

test('the plan of one cinema is kept while stepping through the days', async () => {
  const palace = { id: 'k2', name: 'Palace', city: 'Puri' };
  const both = { items: [...plan.items, { id: 'c3', name: 'Balcony', cinema: palace, shows: [{ ...adminShow, id: 's9', startsAt: at('12:00'), endsAt: at('14:00') }] }] };
  mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [cinema, palace] } : url.searchParams.get('date') === '2027-01-10' ? both : plan));
  const router = open('/admin/day?date=2027-01-10');
  expect(await screen.findByRole('heading', { name: 'Regal, Cuttack' })).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByLabelText('Cinema'), 'Palace, Puri');
  expect(screen.getByRole('heading', { name: 'Palace, Puri' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Regal, Cuttack' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Change showtimes' })).toHaveAttribute('href', '/admin/shows?date=2027-01-10&cinemaId=k2');
  await userEvent.click(screen.getByRole('button', { name: 'Day after' }));
  expect(router.state.location.search).toBe('?date=2027-01-11&cinemaId=k2');
  expect(await screen.findByText('Choose another day or cinema, or add showtimes.')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Cinema'), 'All cinemas');
  expect(screen.getByRole('heading', { name: 'Regal, Cuttack' })).toBeInTheDocument();
});

test('the printed plan lists every show of the chosen cinema in order of time', async () => {
  const palace = { id: 'k2', name: 'Palace', city: 'Puri' };
  const early = { ...adminShow, id: 's5', movie: { id: 'm5', title: 'Early Bird' }, startsAt: at('09:00'), endsAt: at('11:00') };
  const both = { items: [...plan.items, { id: 'c4', name: 'Screen 3', cinema, shows: [early] }, { id: 'c3', name: 'Balcony', cinema: palace, shows: [{ ...adminShow, id: 's9', startsAt: at('12:00'), endsAt: at('14:00') }] }] };
  mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [cinema, palace] } : both));
  window.print = vi.fn();
  open('/admin/day?date=2027-01-10');
  const list = await screen.findByRole('region', { name: 'Showtimes at Regal, Cuttack' });
  expect(within(list).getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual([
    expect.stringMatching(/^11:00 pm to 1:00 amScreen 1Late Show/),
    expect.stringMatching(/^9:00 am to 11:00 amScreen 3Early Bird/),
    expect.stringMatching(/^6:30 pm to 8:00 pmScreen 1.*23 of 126$/),
  ]);
  expect(screen.getByText('10 January 2027')).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByLabelText('Cinema'), 'Palace, Puri');
  expect(screen.getByRole('region', { name: 'Showtimes at Palace, Puri' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Showtimes at Regal, Cuttack' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Print plan' }));
  expect(window.print).toHaveBeenCalledOnce();
});

test('the seats sold on the day are added up, also for one cinema', async () => {
  const palace = { id: 'k2', name: 'Palace', city: 'Puri' };
  const big = { ...adminShow, id: 's9', startsAt: at('12:00'), endsAt: at('14:00'), soldSeats: 0, seatCount: 1200 };
  mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [cinema, palace] } : { items: [...plan.items, { id: 'c3', name: 'Balcony', cinema: palace, shows: [big] }] }));
  open('/admin/day?date=2027-01-10');
  // The two shows at Regal have sold 23 of 126 each.
  expect(await screen.findByText('3 showtimes, 46 of 1,452 seats sold (3%)')).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByLabelText('Cinema'), 'Regal, Cuttack');
  expect(screen.getByText('2 showtimes, 46 of 252 seats sold (18%)')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Cinema'), 'Palace, Puri');
  expect(screen.getByText('1 showtime, 0 of 1,200 seats sold (0%)')).toBeInTheDocument();
});

test('the present time is marked on the plan of today and moves on, but on no other day', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(at('18:29')) });
  mockAdminApi(() => plan);
  open('/admin/day');
  // The plan runs from midnight to 8 pm.
  const line = (await screen.findByText('Now')).parentElement;
  expect(Number.parseFloat(line.style.left)).toBeCloseTo((18 * 60 + 29) / 12, 0);
  const evening = () => within(screen.getByRole('region', { name: 'Day plan' })).getAllByRole('listitem')[1];
  expect(evening()).not.toHaveTextContent('running now');
  await act(() => vi.advanceTimersByTimeAsync(61_000));
  expect(evening()).toHaveTextContent('running now, 6:30 pm to 8:00 pm');
  vi.setSystemTime(new Date(at('09:00', 11)));
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(screen.queryByText('Now')).not.toBeInTheDocument();
  expect(evening()).not.toHaveTextContent('running now');
  vi.useRealTimers();
});
test('the plans of today and tomorrow are one click away, for the same cinema', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(at('01:00')) });
  const get = mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [cinema, { id: 'k2', name: 'Palace', city: 'Puri' }] } : { items: [] }));
  const router = open('/admin/day?date=2027-03-01&cinemaId=k1');
  const today = await screen.findByRole('button', { name: 'Today' });
  expect(today).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(today);
  expect(router.state.location.search).toBe('?date=2027-01-10&cinemaId=k1');
  expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/shows/day?date=2027-01-11');
  vi.useRealTimers();
});
test('the plan counts the screens without showtimes, also for one cinema', async () => {
  const palace = { id: 'k2', name: 'Palace', city: 'Puri' };
  mockAdminApi((url) => (url.pathname === '/admin/cinemas' ? { items: [cinema, palace] } : { items: [...plan.items, { id: 'c3', name: 'Balcony', cinema: palace, shows: [{ ...adminShow, startsAt: at('12:00'), endsAt: at('14:00') }] }] }));
  open('/admin/day?date=2027-01-10');
  expect(await screen.findByText('1 of 3 screens has no showtimes')).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByLabelText('Cinema'), 'Palace, Puri');
  expect(screen.queryByText(/no showtimes$/)).not.toBeInTheDocument();
});
