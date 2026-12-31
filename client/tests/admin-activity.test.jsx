import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { mockAdminApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('changes are listed with person, time and subject', async () => {
  const get = mockAdminApi(() => page([{ id: 'a1', action: 'Cancelled a booking', subject: 'ABCD2345', createdAt: '2027-01-10T13:00:00Z', user: { name: 'Asha Rao', email: 'asha@example.com' } }], 2));
  open('/admin/activity?page=2');
  const [, row] = within(await screen.findByRole('region', { name: 'Activity' })).getAllByRole('row');
  expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([expect.stringMatching(/^Sun, 10 Jan, 6:30\spm$/), 'Asha Raoasha@example.com', 'Cancelled a booking', 'ABCD2345']);
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/activity?page=2');
});

test('an empty list says so', async () => {
  mockAdminApi(() => page([], 0));
  open('/admin/activity');
  expect(await screen.findByText('Nothing has been changed yet.')).toBeInTheDocument();
});

test('a search is kept in the address and starts at the first page', async () => {
  const get = mockAdminApi(() => page([], 0));
  const router = open('/admin/activity?page=3');
  await userEvent.type(await screen.findByLabelText('Change, name or administrator'), 'regal{Enter}');
  expect(router.state.location.search).toBe('?q=regal');
  expect(await screen.findByText('No change matches this search.')).toBeInTheDocument();
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/activity?q=regal&page=1');
});

test('the changes of one day are listed, together with the search', async () => {
  const get = mockAdminApi(() => page([], 0));
  const router = open('/admin/activity?page=3');
  fireEvent.change(await screen.findByLabelText('Day'), { target: { value: '2027-01-10' } });
  expect(router.state.location.search).toBe('?date=2027-01-10');
  expect(await screen.findByText('Nothing was changed on this day.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Change, name or administrator'), 'regal{Enter}');
  expect(await screen.findByText('No change matches this search.')).toBeInTheDocument();
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/activity?q=regal&date=2027-01-10&page=1');
});

test('the download has the same search and day, not only this page', async () => {
  const get = mockAdminApi((url) => (url.pathname.endsWith('/export') ? 'Time\r\n' : page([], 0)));
  open('/admin/activity?q=regal&date=2027-01-10&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  expect(get.mock.calls.at(-1)[0]).toBe('/admin/activity/export?q=regal&date=2027-01-10');
  expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^activity-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFTime\r\n');
});
test('the changes of today and yesterday in India are one click away, and keep the search', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2027-01-10T20:00:00Z') });
  mockAdminApi(() => page([], 0));
  const router = open('/admin/activity?q=regal&page=3');
  await userEvent.click(await screen.findByRole('button', { name: 'Yesterday' }));
  expect(router.state.location.search).toBe('?q=regal&date=2027-01-10');
  await userEvent.click(screen.getByRole('button', { name: 'Today' }));
  expect(router.state.location.search).toBe('?q=regal&date=2027-01-11');
  expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  vi.useRealTimers();
});

test('the changes of one administrator are one click away, on the chosen day and from the first page', async () => {
  const get = mockAdminApi(() => page([{ id: 'a1', action: 'Cancelled a booking', subject: 'ABCD2345', createdAt: '2027-01-10T13:00:00Z', user: { name: 'Asha Rao', email: 'asha@example.com' } }], 3));
  const router = open('/admin/activity?date=2027-01-10&page=2');
  await userEvent.click(await screen.findByRole('link', { name: 'Only changes by Asha Rao' }));
  expect(router.state.location.search).toBe('?q=asha%40example.com&date=2027-01-10');
  await vi.waitFor(() => expect(get.mock.calls.at(-1)[0]).toBe('/admin/activity?q=asha%40example.com&date=2027-01-10&page=1'));
  expect(await screen.findByLabelText('Change, name or administrator')).toHaveValue('asha@example.com');
});
