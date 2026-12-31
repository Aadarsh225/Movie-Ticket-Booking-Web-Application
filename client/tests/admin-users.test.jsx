import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockAdminApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const boss = { id: 'u1', name: 'Boss', email: 'boss@example.com', role: 'admin', spent: 0, createdAt: '2026-01-05T20:00:00Z' };
const ravi = { id: 'u2', name: 'Ravi', email: 'ravi@example.com', role: 'user', spent: 125050, createdAt: '2026-02-05T10:00:00Z' };

test('a user is promoted only after confirming', async () => {
  mockAdminApi(() => page([boss, ravi]));
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ...ravi, role: 'admin' } });
  open('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Make admin: Ravi' }));
  expect(patch).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Make administrator?' })).getByRole('button', { name: 'Make admin' }));
  expect(patch).toHaveBeenCalledWith('/admin/users/u2', { role: 'admin' });
  expect(await screen.findByText('Ravi is now an administrator.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a refusal is explained in the dialog', async () => {
  mockAdminApi(() => page([boss]));
  vi.spyOn(api, 'patch').mockRejectedValue(httpError(409, 'LAST_ADMIN', 'This is the only administrator.'));
  open('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove admin access: Boss' }));
  await userEvent.click(screen.getByRole('button', { name: 'Remove access' }));
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('This is the only administrator.');
});

test('searching returns to the first page, and paging keeps the search', async () => {
  const get = mockAdminApi(() => page([ravi], 3));
  const router = open('/admin/users?page=2');
  await userEvent.type(await screen.findByLabelText('Name or email'), ' ravi {Enter}');
  expect(router.state.location.search).toBe('?q=ravi');
  await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
  expect(router.state.location.search).toBe('?q=ravi&page=2');
  expect(get.mock.lastCall[0]).toBe('/admin/users?q=ravi&page=2');
});

test('the page of one customer shows payments, bookings and messages, and leads to the rest', async () => {
  const message = { id: 'q1', text: 'Is there parking?', answer: null, createdAt: '2027-01-10T20:00:00Z' };
  const details = { ...ravi, spent: 50050, paidBookings: 1, cancelledBookings: 3, missedBookings: 2, bookings: { items: [{ ...booking, status: 'confirmed' }], total: 12 }, messages: { items: [message], total: 14 } };
  const get = mockAdminApi((url) => (url.pathname === '/admin/users/u2' ? details : page([ravi])));
  open('/admin/users');
  await userEvent.click(await screen.findByRole('link', { name: 'Ravi' }));
  expect(await screen.findByRole('heading', { name: 'Ravi', level: 1 })).toBeInTheDocument();
  expect(get).toHaveBeenLastCalledWith('/admin/users/u2', expect.anything());
  expect(screen.getByText('Paid in total').parentElement).toHaveTextContent('₹500.50');
  expect(screen.getByText('Cancelled after paying').parentElement).toHaveTextContent('3');
  expect(screen.getByText('Did not come').parentElement).toHaveTextContent('2');
  expect(screen.getByRole('link', { name: 'ABCD2345' })).toHaveAttribute('href', '/admin/bookings?q=ABCD2345');
  expect(screen.getByRole('link', { name: 'See all 12 bookings' })).toHaveAttribute('href', '/admin/bookings?q=ravi%40example.com');
  expect(screen.getByText('Is there parking?')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Answer waiting messages' })).toHaveAttribute('href', '/admin/messages?q=ravi%40example.com&state=waiting');
  expect(screen.getByRole('link', { name: 'See all 14 messages' })).toHaveAttribute('href', '/admin/messages?q=ravi%40example.com');
});

test('a customer without bookings, and one who does not exist, are explained', async () => {
  mockAdminApi((url) => {
    if (url.pathname === '/admin/users/u2') return { ...ravi, spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 } };
    throw httpError(404, 'USER_NOT_FOUND', 'This user does not exist.');
  });
  const router = open('/admin/users/u2');
  expect(await screen.findByText('No bookings yet.')).toBeInTheDocument();
  expect(screen.getByText('No messages yet.')).toBeInTheDocument();
  await act(() => router.navigate('/admin/users/u9'));
  expect(await screen.findByText('This user does not exist.')).toBeInTheDocument();
});

test('a customer is blocked after confirming, and can be unblocked', async () => {
  let stored = { ...ravi, blockedAt: null, spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 } };
  mockAdminApi(() => stored);
  const put = vi.spyOn(api, 'put').mockImplementation(async (url, { blocked }) => ({ data: (stored = { ...stored, blockedAt: blocked ? '2027-01-10T20:00:00Z' : null }) }));
  open('/admin/users/u2');
  await userEvent.click(await screen.findByRole('button', { name: 'Block customer' }));
  expect(put).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Block customer?' })).getByRole('button', { name: 'Block' }));
  expect(put).toHaveBeenCalledWith('/admin/users/u2/blocked', { blocked: true });
  expect(await screen.findByText('Blocked since 11 January 2027')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Unblock customer' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Unblock' }));
  expect(await screen.findByRole('button', { name: 'Block customer' })).toBeInTheDocument();
  expect(screen.getByText('Ravi is no longer blocked.')).toBeInTheDocument();
});

test('an administrator is not offered to be blocked', async () => {
  mockAdminApi(() => ({ ...boss, spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 } }));
  open('/admin/users/u1');
  expect(await screen.findByText(/^Administrator since/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /block/i })).not.toBeInTheDocument();
});

test('only blocked customers are listed, and an empty list says so', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/users?page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Blocked customers');
  expect(router.state.location.search).toBe('?group=blocked');
  expect(await screen.findByText('No customer is blocked.')).toBeInTheDocument();
  expect(get.mock.lastCall[0]).toBe('/admin/users?group=blocked&page=1');
});

test('the list shows what each customer paid and can begin with the most', async () => {
  const get = mockAdminApi(() => page([ravi]));
  const router = open('/admin/users?group=blocked');
  expect(await screen.findByRole('row', { name: /^Ravi/ })).toHaveTextContent('₹1,250.50');
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Most spent first');
  expect(router.state.location.search).toBe('?group=blocked&sort=spent');
  await screen.findByRole('row', { name: /^Ravi/ });
  expect(get.mock.lastCall[0]).toBe('/admin/users?group=blocked&sort=spent&page=1');
});

test('the page of a customer lists the reviews they wrote', async () => {
  const review = { id: 'r1', rating: 2, text: 'Too <b>loud</b>', createdAt: '2027-01-10T20:00:00Z', movie: { id: 'm1', title: 'Night Train' } };
  mockAdminApi(() => ({ ...ravi, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 }, reviews: { items: [review], total: 14 } }));
  open('/admin/users/u2');
  expect(await screen.findByText('Too <b>loud</b>')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Night Train' })).toHaveAttribute('href', '/movies/m1#reviews');
  expect(screen.getByRole('img', { name: '2 out of 5 stars' })).toBeInTheDocument();
  expect(screen.getByText('The latest 1 of 14 reviews.')).toBeInTheDocument();
});

test('the list can begin with the newest users', async () => {
  const get = mockAdminApi(() => page([ravi]));
  open('/admin/users?q=ravi');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Newest first');
  await screen.findByRole('row', { name: /^Ravi/ });
  expect(get.mock.lastCall[0]).toBe('/admin/users?q=ravi&sort=newest&page=1');
});

test('a note about a customer is kept after a failed try, saved and removed', async () => {
  mockAdminApi(() => ({ ...ravi, staffNote: 'Prefers the aisle', spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 } }));
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/admin/users/u2');
  const field = await screen.findByLabelText('Note for staff');
  expect(field).toHaveValue('Prefers the aisle');
  await userEvent.type(field, ' seat');
  await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  expect(field).toHaveValue('Prefers the aisle seat');
  put.mockImplementation(async (url, { note }) => ({ data: { id: 'u2', staffNote: note || null } }));
  await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(await screen.findByText('The note was saved.')).toBeInTheDocument();
  expect(put).toHaveBeenLastCalledWith('/admin/users/u2/note', { note: 'Prefers the aisle seat' });
  await userEvent.clear(field);
  await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(await screen.findByText('The note was removed.')).toBeInTheDocument();
});

test('customers without a paid booking are listed, and an empty list says so', async () => {
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/users');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Without a paid booking');
  expect(router.state.location.search).toBe('?group=unpaid');
  expect(await screen.findByText('Every customer has a paid booking.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/users?group=unpaid&page=1');
});

test('the download has the same search, group and order, not only this page', async () => {
  const get = mockAdminApi((url) => (url.pathname.endsWith('/export') ? 'Name\r\n' : page([ravi])));
  open('/admin/users?q=ravi&group=unpaid&sort=spent&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/users/export?q=ravi&group=unpaid&sort=spent');
  expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^users-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFName\r\n');
});

test('customers who have not been back are listed, and none is explained', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/users' && url.searchParams.get('group') ? page([]) : page([boss, ravi])));
  const router = open('/admin/users');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Not back for 90 days');
  expect(router.state.location.search).toBe('?group=lapsed');
  expect(await screen.findByText('Everyone who has seen a film here came in the last 90 days, or will come again.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/users?group=lapsed&page=1');
});
test('customers who did not come are listed, and none is explained', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/users' && url.searchParams.get('group') ? page([]) : page([boss, ravi])));
  open('/admin/users');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Did not come at least twice');
  expect(await screen.findByText(/^No customer has missed two paid showtimes/)).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/users?group=missed&page=1');
});
test('the page of a customer says when their last and next shows are, if any', async () => {
  let shows = { lastShowAt: '2026-12-10T20:00:00Z', nextShowAt: '2027-01-10T13:00:00Z' };
  mockAdminApi(() => ({ ...ravi, spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 }, ...shows }));
  open('/admin/users/u2');
  expect(await screen.findByText('Last show with a paid ticket: 11 December 2026')).toBeInTheDocument();
  expect(screen.getByText('Next show with a paid ticket: 10 January 2027')).toBeInTheDocument();
  cleanup();
  shows = { lastShowAt: null, nextShowAt: null };
  open('/admin/users/u2');
  await screen.findByText('No bookings yet.');
  expect(screen.queryByText(/show with a paid ticket/)).not.toBeInTheDocument();
});
test('users can be listed from A to Z', async () => {
  const get = mockAdminApi(() => page([boss, ravi]));
  open('/admin/users');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Name A to Z');
  await vi.waitFor(() => expect(get.mock.calls.map(([url]) => url)).toContain('/admin/users?sort=name&page=1'));
});
test('customers who joined this week are listed, and none is explained', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/admin/users' && url.searchParams.get('group') ? page([]) : page([boss, ravi])));
  open('/admin/users');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Joined in the last 7 days');
  expect(await screen.findByText('No customer joined in the last 7 days.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/users?group=new&page=1');
});
test('the email address of a customer can be copied', async () => {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  mockAdminApi(() => ({ ...ravi, spent: 0, paidBookings: 0, bookings: { items: [], total: 0 }, messages: { items: [], total: 0 } }));
  open('/admin/users/u2');
  await user.click(await screen.findByRole('button', { name: 'Copy email' }));
  expect(writeText).toHaveBeenCalledWith(ravi.email);
  expect(await screen.findByText(`${ravi.email} was copied.`)).toBeInTheDocument();
  delete navigator.clipboard;
});
