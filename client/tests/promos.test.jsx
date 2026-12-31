import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockAdminApi, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('a refused code is explained, and a good one lowers the price to pay', async () => {
  let stored = booking;
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/snacks': { items: [] } })[url.pathname] ?? stored);
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(400, 'PROMO_INVALID', 'This promo code is not valid.'));
  open('/bookings/b1');
  const field = await screen.findByLabelText('Promo code');
  await userEvent.type(field, 'nope{Enter}');
  expect(await screen.findByText('This promo code is not valid.')).toBeInTheDocument();
  expect(field).toHaveAccessibleDescription('This promo code is not valid.');

  post.mockImplementation(async () => ({ data: (stored = { ...booking, promoCode: 'SAVE20', discount: 10010, total: 40040 }) }));
  await userEvent.clear(field);
  await userEvent.type(field, 'save20{Enter}');
  expect(post).toHaveBeenLastCalledWith('/bookings/b1/promo', { code: 'save20' });
  expect(await screen.findByRole('button', { name: 'Pay ₹400.40' })).toBeInTheDocument();
  expect(screen.getByText('−₹100.10')).toBeInTheDocument();
});

test('administrators add codes and turn them off', async () => {
  const promo = { id: 'p1', code: 'SAVE20', percentOff: 20, lastDay: null, maxUses: 5, uses: 5, revenue: 160000, discount: 40000, isActive: true };
  mockAdminApi(() => ({ items: [promo, { ...promo, id: 'p2', code: 'OLD', lastDay: '2020-01-01', maxUses: null, uses: 0, revenue: 0, discount: 0 }, { ...promo, id: 'p3', code: 'NEXT', firstDay: '2099-01-05', maxUses: null }] }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: promo });
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { ...promo, isActive: false } });
  open('/admin/promos');
  expect(within(await screen.findByRole('row', { name: /SAVE20/ })).getByText('Used up')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /SAVE20/ })).toHaveTextContent('₹1,600after ₹400 off');
  expect(screen.getByRole('row', { name: /OLD/ })).toHaveTextContent('₹0Ended');
  expect(within(screen.getByRole('row', { name: /OLD/ })).getByText('Ended')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /NEXT/ })).toHaveTextContent(/No endfrom 5 January 2099.*Starts later/);

  await userEvent.click(screen.getByRole('button', { name: 'Add code' }));
  fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'SAVE20' } });
  fireEvent.change(screen.getByLabelText('Percent off'), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText('First day'), { target: { value: '2099-01-01' } });
  fireEvent.change(screen.getByLabelText('Minimum price in rupees'), { target: { value: '499.5' } });
  await userEvent.click(screen.getByLabelText("Only for a customer's first booking"));
  await userEvent.click(screen.getByLabelText('Show it to every visitor as an offer'));
  await userEvent.click(screen.getByRole('button', { name: 'Save code' }));
  expect(post).toHaveBeenCalledWith('/admin/promos', { code: 'SAVE20', percentOff: 20, firstDay: '2099-01-01', lastDay: null, maxUses: null, minSpend: 49950, firstBooking: true, isPublic: true });

  await userEvent.click(await screen.findByRole('button', { name: 'Turn off SAVE20' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }));
  expect(patch).toHaveBeenCalledWith('/admin/promos/p1', { isActive: false });
  expect(await screen.findByText('SAVE20 is off.')).toBeInTheDocument();

  await userEvent.click(await screen.findByRole('button', { name: 'Show SAVE20' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Show' }));
  expect(patch).toHaveBeenLastCalledWith('/admin/promos/p1', { isPublic: true });
});

const offers = [
  { code: 'DIWALI25', percentOff: 25, lastDay: '2027-01-05', minSpend: 50000 },
  { code: 'TEN', percentOff: 10, lastDay: null, firstBooking: true },
];

test('an offer is used with one click, and the one in use is not offered again', async () => {
  let stored = booking;
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/snacks': { items: [] } })[url.pathname] ?? stored, '', offers);
  const post = vi.spyOn(api, 'post').mockImplementation(async () => ({ data: (stored = { ...booking, promoCode: 'DIWALI25', discount: 12512, total: 37538 }) }));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Use code DIWALI25' }));
  expect(post).toHaveBeenCalledWith('/bookings/b1/promo', { code: 'DIWALI25' });
  expect(await screen.findByRole('button', { name: 'Pay ₹375.38' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Use code TEN' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Use code DIWALI25' })).not.toBeInTheDocument();
});

test('the home page lists the offers', async () => {
  mockApi(() => ({ items: [], page: 1, pages: 0, total: 0 }), '', offers);
  open('/');
  const section = await screen.findByRole('region', { name: 'Offers' });
  expect(within(section).getByText(/^Until 5 January 2027 \(.+\)$/)).toBeInTheDocument();
  expect(within(section).getAllByText(/^On bookings of/).map((note) => note.textContent)).toEqual(['On bookings of ₹500 or more']);
  expect(within(section).getAllByText('On your first booking')).toHaveLength(1);
  expect(within(section).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Copy DIWALI25', 'Copy TEN']);
});

test('a code without paid bookings can be deleted, and a refusal is explained', async () => {
  const promo = { id: 'p1', code: 'TYPO', percentOff: 20, lastDay: null, maxUses: null, uses: 0, revenue: 0, discount: 0, isActive: true };
  mockAdminApi(() => ({ items: [promo, { ...promo, id: 'p2', code: 'USED', uses: 1 }] }));
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(409, 'PROMO_IN_USE', 'A booking has this promo code.'));
  open('/admin/promos');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete TYPO' }));
  expect(screen.queryByRole('button', { name: 'Delete USED' })).not.toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'Delete TYPO?' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Delete code' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('A booking has this promo code.');
  remove.mockResolvedValue({ data: { result: 'deleted' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Delete code' }));
  expect(remove).toHaveBeenLastCalledWith('/admin/promos/p1');
  expect(await screen.findByText('TYPO was deleted.')).toBeInTheDocument();
});

test('the limits of a code can be changed or removed, and a refusal is explained', async () => {
  const promo = { id: 'p1', code: 'SAVE20', percentOff: 20, lastDay: '2099-01-05', maxUses: 5, uses: 5, revenue: 0, discount: 0, isActive: true };
  mockAdminApi(() => ({ items: [promo] }));
  const patch = vi.spyOn(api, 'patch').mockRejectedValueOnce(httpError(409, 'PROMO_DAYS', 'The last day cannot be before the first day.'));
  open('/admin/promos');
  const change = async (lastDay, maxUses) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Change limits of SAVE20' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Change limits of SAVE20' }));
    expect(dialog.getByLabelText('Last day')).toHaveValue('2099-01-05');
    expect(dialog.getByLabelText('Number of bookings')).toHaveValue(5);
    fireEvent.change(dialog.getByLabelText('Last day'), { target: { value: lastDay } });
    fireEvent.change(dialog.getByLabelText('Number of bookings'), { target: { value: maxUses } });
    await userEvent.click(dialog.getByRole('button', { name: 'Save limits' }));
    return dialog;
  };
  const dialog = await change('2099-02-10', '8');
  expect(await dialog.findByText('The last day cannot be before the first day.')).toBeInTheDocument();
  patch.mockResolvedValue({ data: promo });
  await userEvent.click(dialog.getByRole('button', { name: 'Save limits' }));
  expect(patch).toHaveBeenLastCalledWith('/admin/promos/p1', { lastDay: '2099-02-10', maxUses: 8 });
  expect(await screen.findByText('The limits of SAVE20 were changed.')).toBeInTheDocument();
  await change('', '');
  expect(patch).toHaveBeenLastCalledWith('/admin/promos/p1', { lastDay: null, maxUses: null });
});

test('codes are listed by state, also when none has it', async () => {
  const promo = { id: 'p1', code: 'WORKS', percentOff: 20, lastDay: null, maxUses: 5, uses: 1, revenue: 100, discount: 0, isActive: true };
  const codes = [promo, { ...promo, id: 'p2', code: 'FULL', uses: 5 }, { ...promo, id: 'p3', code: 'OVER', lastDay: '2020-01-01' }, { ...promo, id: 'p4', code: 'NEXT', firstDay: '2099-01-05' }];
  mockAdminApi(() => ({ items: codes }));
  open('/admin/promos');
  const field = await screen.findByLabelText('State');
  const shown = () => screen.queryAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent);
  expect(shown()).toEqual(['WORKS', 'FULL', 'OVER', 'NEXT']);
  for (const [state, code] of [['Active', 'WORKS'], ['Used up', 'FULL'], ['Ended', 'OVER'], ['Starts later', 'NEXT']]) {
    await userEvent.selectOptions(field, state);
    expect(shown()).toEqual([code]);
  }
  await userEvent.selectOptions(field, 'Off');
  expect(shown()).toEqual([]);
  expect(screen.getByText('No code has this state.')).toBeInTheDocument();
});

test('codes are sorted by what they brought in or their use, together with the state', async () => {
  const promo = { percentOff: 20, lastDay: null, maxUses: null, discount: 0, isActive: true };
  const codes = [['NEW', 0, 0], ['OFTEN', 9, 5000], ['RICH', 2, 90000], ['OFF', 5, 70000, false]].map(([code, uses, revenue, isActive = true]) => ({ ...promo, id: code, code, uses, revenue, isActive }));
  mockAdminApi(() => ({ items: codes }));
  open('/admin/promos');
  const field = await screen.findByLabelText('Sort by');
  const shown = () => screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent);
  expect(shown()).toEqual(['NEW', 'OFTEN', 'RICH', 'OFF']);
  await userEvent.selectOptions(field, 'Brought in most first');
  expect(shown()).toEqual(['RICH', 'OFF', 'OFTEN', 'NEW']);
  await userEvent.selectOptions(screen.getByLabelText('State'), 'Active');
  expect(shown()).toEqual(['RICH', 'OFTEN', 'NEW']);
  await userEvent.selectOptions(field, 'Most paid bookings first');
  expect(shown()).toEqual(['OFTEN', 'RICH', 'NEW']);
});

test('an offer says how many days it still lasts, by the calendar in India', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-03T19:00:00Z') });
  try {
    mockApi(() => ({ items: [], page: 1, pages: 0, total: 0 }), '', ['2027-01-04', '2027-01-05', '2027-01-09'].map((lastDay, index) => ({ code: `CODE${index}`, percentOff: 10, lastDay })));
    open('/');
    const section = await screen.findByRole('region', { name: 'Offers' });
    expect(within(section).getAllByText(/^Until/).map((line) => line.textContent)).toEqual(['Until 4 January 2027 (today)', 'Until 5 January 2027 (tomorrow)', 'Until 9 January 2027 (in 5 days)']);
  } finally {
    vi.useRealTimers();
  }
});

test('a code is removed with one click, and a refusal is explained', async () => {
  const reduced = { ...booking, promoCode: 'SAVE20', discount: 10010, total: 40040 };
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/snacks': { items: [] } })[url.pathname] ?? reduced);
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(409, 'BOOKING_NOT_PAYABLE', 'A promo code can only be removed before paying.'));
  open('/bookings/b1');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove code SAVE20' }));
  expect(await screen.findByText('A promo code can only be removed before paying.')).toBeInTheDocument();
  remove.mockResolvedValue({ data: { ...booking, promoCode: null, discount: 0 } });
  await userEvent.click(screen.getByRole('button', { name: 'Remove code SAVE20' }));
  expect(remove).toHaveBeenLastCalledWith('/bookings/b1/promo');
  expect(await screen.findByText('SAVE20 was removed.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pay ₹500.50' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Remove code SAVE20' })).not.toBeInTheDocument();
});

test('the promo codes of the list are downloaded with their state, in the order shown', async () => {
  const promo = { id: 'p1', code: 'SAVE20', percentOff: 20, firstDay: null, lastDay: null, maxUses: null, minSpend: 49950, firstBooking: true, isPublic: true, uses: 1, revenue: 160050, discount: 40000, isActive: true };
  mockAdminApi(() => ({ items: [promo, { ...promo, id: 'p2', code: 'OLD', lastDay: '2020-01-31', maxUses: 5 }, { ...promo, id: 'p3', code: 'TEN', percentOff: 10, minSpend: null, firstBooking: false, isPublic: false, uses: 3 }] }));
  open('/admin/promos');
  await userEvent.selectOptions(await screen.findByLabelText('State'), 'Active');
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Most paid bookings first');
  await userEvent.click(screen.getByRole('button', { name: 'Download as spreadsheet' }));
  const [name, type, text] = saveFile.mock.lastCall;
  expect([name, type]).toEqual([expect.stringMatching(/^promo-codes-\d{4}-\d\d-\d\d\.csv$/), 'text/csv']);
  expect(text.split('\r\n').slice(1)).toEqual(['TEN,10,,No,,,3,,1600.50,400.00,Active,No', 'SAVE20,20,499.50,Yes,,,1,,1600.50,400.00,Active,Yes', '']);
  await userEvent.selectOptions(screen.getByLabelText('State'), 'Off');
  expect(screen.queryByRole('button', { name: 'Download as spreadsheet' })).not.toBeInTheDocument();
});

test('a used code leads to its paid bookings, and the filter can be taken off', async () => {
  const promo = { id: 'p1', code: 'SAVE20', percentOff: 20, isActive: true, isPublic: false, uses: 3, maxUses: 10, revenue: 90000, discount: 20000 };
  const get = mockAdminApi((url) => (url.pathname === '/admin/promos' ? { items: [promo, { ...promo, id: 'p2', code: 'FRESH', uses: 0, maxUses: null }] } : { items: [], pages: 0, total: 0, paid: 0 }));
  const router = open('/admin/promos');
  const link = await screen.findByRole('link', { name: '3 of 10 paid bookings with SAVE20' });
  expect(screen.queryByRole('link', { name: /FRESH/ })).not.toBeInTheDocument();
  await userEvent.click(link);
  expect(await screen.findByText('Only bookings with the promo code')).toHaveTextContent('Only bookings with the promo code SAVE20');
  await screen.findByText('No booking matches these filters.');
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/bookings?status=confirmed&promo=SAVE20&page=1');
  await userEvent.click(screen.getByRole('button', { name: 'Show bookings with any code or none' }));
  expect(router.state.location.search).toBe('?status=confirmed');
});

test('codes are found while typing, together with the state', async () => {
  const promo = { percentOff: 20, isActive: true, isPublic: false, uses: 0, revenue: 0, discount: 0 };
  mockAdminApi(() => ({ items: ['DIWALI20', 'DIWALI10', 'HOLI'].map((code) => ({ ...promo, id: code, code, isActive: code !== 'DIWALI10' })) }));
  open('/admin/promos');
  const codes = () => within(screen.getByRole('region', { name: 'Promo codes' })).getAllByRole('row').slice(1).map((row) => row.cells[0].textContent);
  await userEvent.type(await screen.findByLabelText('Find a code'), ' diwali');
  expect(codes()).toEqual(['DIWALI20', 'DIWALI10']);
  await userEvent.selectOptions(screen.getByLabelText('State'), 'Off');
  expect(codes()).toEqual(['DIWALI10']);
  await userEvent.type(screen.getByLabelText('Find a code'), '99');
  expect(screen.getByText('No code matches.')).toBeInTheDocument();
});
test('a code that nobody can guess is made up, and can still be changed', async () => {
  mockAdminApi(() => ({ items: [] }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'p1', code: 'X' } });
  open('/admin/promos');
  await userEvent.click(await screen.findByRole('button', { name: 'Add code' }));
  const field = screen.getByLabelText('Code');
  const codes = new Set();
  for (let index = 0; index < 5; index += 1) {
    await userEvent.click(screen.getByRole('button', { name: 'Make up a code' }));
    expect(field.value).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    codes.add(field.value);
  }
  expect(codes.size).toBe(5);
  expect(field).toHaveFocus();
  expect(post).not.toHaveBeenCalled();
  const code = `${field.value}X`;
  await userEvent.type(field, 'X');
  await userEvent.type(screen.getByLabelText('Percent off'), '10');
  await userEvent.click(screen.getByRole('button', { name: 'Save code' }));
  expect(post).toHaveBeenCalledWith('/admin/promos', expect.objectContaining({ code, percentOff: 10 }));
});
test('the codes that end first can be listed first, and those that are over last', async () => {
  const promo = { percentOff: 20, isActive: true, isPublic: false, uses: 0, revenue: 0, discount: 0 };
  const lastDays = { OVER: '2020-01-31', NEVER: null, LATE: '2099-05-01', SOON: '2099-01-01' };
  mockAdminApi(() => ({ items: Object.entries(lastDays).map(([code, lastDay]) => ({ ...promo, id: code, code, lastDay })) }));
  open('/admin/promos');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Ending first');
  const rows = within(screen.getByRole('region', { name: 'Promo codes' })).getAllByRole('row').slice(1);
  expect(rows.map((row) => row.cells[0].textContent)).toEqual(['SOON', 'LATE', 'NEVER', 'OVER']);
});
test('a code that works is shared with all its conditions, and others cannot be shared', async () => {
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  const plain = { id: 'p1', code: 'SAVE20', percentOff: 20, lastDay: null, maxUses: null, uses: 0, revenue: 0, discount: 0, isActive: true };
  mockAdminApi(() => ({ items: [plain, { ...plain, id: 'p2', code: 'FIRST10', percentOff: 10, lastDay: '2099-01-05', minSpend: 50000, firstBooking: true }, { ...plain, id: 'p3', code: 'OLD', lastDay: '2020-01-01' }, { ...plain, id: 'p4', code: 'NOTON', isActive: false }] }));
  open('/admin/promos');
  await userEvent.click(await screen.findByRole('button', { name: 'Share SAVE20' }));
  const url = `${window.location.origin}/movies`;
  expect(share).toHaveBeenLastCalledWith({ title: '20% off', text: '20% off your film tickets with the code SAVE20. Book here:', url });
  await userEvent.click(screen.getByRole('button', { name: 'Share FIRST10' }));
  expect(share).toHaveBeenLastCalledWith({ title: '10% off', text: '10% off your film tickets with the code FIRST10, on bookings of ₹500 or more, on your first booking, until 5 January 2099. Book here:', url });
  expect(screen.getAllByRole('button', { name: /^Share/ })).toHaveLength(2);
  delete navigator.share;
});

test('a new code begins like an old one, without its code and dates', async () => {
  const old = { id: 'p1', code: 'DIWALI25', percentOff: 25, firstDay: '2020-01-01', lastDay: '2020-01-05', maxUses: 40, minSpend: 49950, firstBooking: true, isPublic: true, uses: 40, revenue: 0, discount: 0, isActive: true };
  mockAdminApi(() => ({ items: [old] }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...old, id: 'p2', code: 'DIWALI26' } });
  open('/admin/promos');
  await userEvent.click(await screen.findByRole('button', { name: 'Add similar code to DIWALI25' }));
  expect(screen.getByLabelText('Code')).toHaveValue('');
  expect(screen.getByLabelText('Last day')).toHaveValue('');
  await userEvent.type(screen.getByLabelText('Code'), 'DIWALI26');
  await userEvent.click(screen.getByRole('button', { name: 'Save code' }));
  expect(post).toHaveBeenCalledWith('/admin/promos', { code: 'DIWALI26', percentOff: 25, firstDay: null, lastDay: null, maxUses: 40, minSpend: 49950, firstBooking: true, isPublic: true });
  expect(await screen.findByText('DIWALI26 was added.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add code' }));
  expect(screen.getByLabelText('Percent off')).toHaveValue(null);
  expect(screen.getByLabelText('Show it to every visitor as an offer')).not.toBeChecked();
});
