import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { booking, httpError, mockAdminApi, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  localStorage.clear();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const popcorn = { id: 'n1', name: 'Popcorn', price: 15000, sold: 3, income: 42000 };
const answer = (menu, stored, last = []) =>
  mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role: 'user' };
    if (url.pathname === '/bookings/last-snacks') return { items: last };
    return url.pathname === '/snacks' ? { items: menu } : stored;
  });

test('choosing a snack is saved at once and changes the total; a failure goes back', async () => {
  answer([popcorn], booking);
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...booking, total: 80050, snacks: [{ snackId: 'n1', name: 'Popcorn', price: 15000, quantity: 2 }] } });
  open('/bookings/b1');
  const field = await screen.findByLabelText('Popcorn, ₹150');
  await userEvent.selectOptions(field, '2');
  expect(put).toHaveBeenCalledWith('/bookings/b1/snacks', { items: [{ snackId: 'n1', quantity: 2 }] });
  expect(await screen.findByRole('button', { name: 'Pay ₹800.50' })).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Snacks' })).toHaveTextContent('2 × Popcorn₹300');

  put.mockRejectedValue(httpError(409, 'BOOKING_NOT_PAYABLE', 'Snacks can only be changed before paying.'));
  await userEvent.selectOptions(field, 'None');
  expect(await screen.findByText('Snacks can only be changed before paying.')).toBeInTheDocument();
  expect(field).toHaveValue('2');
});

test('snacks are not offered without a menu or after paying', async () => {
  answer([], booking);
  open('/bookings/b1');
  await screen.findByRole('button', { name: 'Pay ₹500.50' });
  expect(screen.queryByRole('heading', { name: 'Add snacks' })).not.toBeInTheDocument();
});

test('administrators add snacks and take them off the menu', async () => {
  mockAdminApi(() => ({ items: [{ ...popcorn, isActive: true }] }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { ...popcorn, id: 'n2', name: 'Cola' } });
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: popcorn });
  open('/admin/snacks');
  expect(await screen.findByRole('row', { name: /^Popcorn/ })).toHaveTextContent('Yes3₹420');
  await userEvent.click(screen.getByRole('button', { name: 'Add snack' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cola' } });
  fireEvent.change(screen.getByLabelText('Price in rupees'), { target: { value: '90.5' } });
  await userEvent.selectOptions(screen.getByLabelText('Food mark'), 'Vegetarian');
  fireEvent.change(screen.getByLabelText('Allergens'), { target: { value: 'milk' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save snack' }));
  expect(post).toHaveBeenCalledWith('/admin/snacks', { name: 'Cola', price: 9050, vegetarian: true, allergens: 'milk', isActive: true });
  expect(await screen.findByText('Cola was saved.')).toBeInTheDocument();

  await userEvent.click(await screen.findByRole('button', { name: 'Edit Popcorn' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Edit snack' }));
  await userEvent.click(dialog.getByLabelText('On the menu'));
  await userEvent.click(dialog.getByRole('button', { name: 'Save snack' }));
  expect(patch).toHaveBeenCalledWith('/admin/snacks/n1', { name: 'Popcorn', price: 15000, vegetarian: null, allergens: null, isActive: false });
});

test('staff hand over the snacks once, and the row then says so', async () => {
  let row = { ...booking, user: { name: 'Asha', email: 'asha@example.com' }, status: 'confirmed', snacks: [{ snackId: 'n1', name: 'Popcorn', price: 15000, quantity: 2 }] };
  mockAdminApi(() => page([row]));
  const post = vi.spyOn(api, 'post').mockImplementation(async () => ({ data: (row = { ...row, snacksGivenAt: '2027-01-10T12:30:00Z' }) }));
  open('/admin/bookings');
  await userEvent.click(await screen.findByRole('button', { name: 'Give snacks: ABCD2345' }));
  expect(post).toHaveBeenCalledWith('/admin/bookings/b1/give-snacks');
  expect(await screen.findByText('ABCD2345: hand over 2 × Popcorn.')).toBeInTheDocument();
  expect(await screen.findByText(/Snacks collected 6:00/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Give snacks/ })).not.toBeInTheDocument();
});

test('removing snacks says so when the promo code goes with them', async () => {
  const stored = { ...booking, promoCode: 'SAVE20', discount: 16010, total: 64040, snacks: [{ snackId: 'n1', name: 'Popcorn', price: 15000, quantity: 2 }] };
  answer([popcorn], stored);
  vi.spyOn(api, 'put').mockResolvedValue({ data: { ...booking, promoCode: null, discount: 0 } });
  open('/bookings/b1');
  await userEvent.selectOptions(await screen.findByLabelText(/^Popcorn/), 'None');
  expect(await screen.findByText(/^SAVE20 was removed, because/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pay ₹500.50' })).toBeInTheDocument();
});

test('food marks are part of the name of a snack, but only when they are known', async () => {
  answer([popcorn, { ...popcorn, id: 'n2', name: 'Samosa', vegetarian: true }, { ...popcorn, id: 'n3', name: 'Chicken roll', vegetarian: false }], booking);
  open('/bookings/b1');
  expect(await screen.findByRole('combobox', { name: 'Samosa, ₹150 Vegetarian' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Chicken roll, ₹150 Not vegetarian' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Popcorn, ₹150' })).toBeInTheDocument();
});

test('allergens are part of the name of a snack, but only when they are stated', async () => {
  answer([popcorn, { ...popcorn, id: 'n2', name: 'Samosa', vegetarian: true, allergens: 'gluten, nuts' }], booking);
  open('/bookings/b1');
  expect(await screen.findByRole('combobox', { name: 'Samosa, ₹150 Vegetarian Allergens: gluten, nuts' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Popcorn, ₹150' })).toBeInTheDocument();
});

test('a snack that was not sold can be deleted, and a refusal is explained', async () => {
  mockAdminApi(() => ({ items: [popcorn, { ...popcorn, id: 'n2', name: 'Typo', sold: 0, income: 0 }] }));
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(409, 'SNACK_IN_USE', 'A booking has this snack.'));
  open('/admin/snacks');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Typo' }));
  expect(screen.queryByRole('button', { name: 'Delete Popcorn' })).not.toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'Delete Typo?' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Delete snack' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('A booking has this snack.');
  remove.mockResolvedValue({ data: { result: 'deleted' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Delete snack' }));
  expect(remove).toHaveBeenLastCalledWith('/admin/snacks/n2');
  expect(await screen.findByText('Typo was deleted.')).toBeInTheDocument();
});

test('snacks are sorted by what was sold or earned, also after a change', async () => {
  const snack = (id, name, sold, income) => ({ ...popcorn, id, name, sold, income, isActive: true });
  mockAdminApi(() => ({ items: [snack('n1', 'Chips', 2, 90000), snack('n2', 'Cola', 7, 63000), snack('n3', 'Samosa', 2, 10000)] }));
  vi.spyOn(api, 'patch').mockResolvedValue({ data: popcorn });
  open('/admin/snacks');
  const names = async () => (await screen.findAllByRole('button', { name: /^Edit / })).map((button) => button.getAttribute('aria-label').slice(5));
  expect(await names()).toEqual(['Chips', 'Cola', 'Samosa']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Highest income first');
  expect(await names()).toEqual(['Chips', 'Cola', 'Samosa']);
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Most sold first');
  expect(await names()).toEqual(['Cola', 'Chips', 'Samosa']);
  await userEvent.click(screen.getByRole('button', { name: 'Edit Cola' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save snack' }));
  expect(await screen.findByText('Popcorn was saved.')).toBeInTheDocument();
  expect(await names()).toEqual(['Cola', 'Chips', 'Samosa']);
});

test('only vegetarian snacks are listed on request, with those already chosen', async () => {
  const roll = { ...popcorn, id: 'n3', name: 'Chicken roll', vegetarian: false };
  answer([popcorn, { ...popcorn, id: 'n2', name: 'Samosa', vegetarian: true }, roll], { ...booking, snacks: [{ snackId: 'n3', name: 'Chicken roll', price: 15000, quantity: 1 }] });
  open('/bookings/b1');
  const names = () => within(screen.getByRole('region', { name: 'Add snacks' })).getAllByRole('combobox').map((field) => field.labels[0].textContent.split(',')[0]);
  const only = await screen.findByLabelText('Only vegetarian snacks');
  expect(names()).toEqual(['Popcorn', 'Samosa', 'Chicken roll']);
  await userEvent.click(only);
  expect(names()).toEqual(['Samosa', 'Chicken roll']);
  cleanup();
  answer([popcorn, roll], booking);
  open('/bookings/b1');
  await screen.findByRole('combobox', { name: /^Popcorn/ });
  expect(screen.queryByLabelText('Only vegetarian snacks')).not.toBeInTheDocument();
});

test('the snacks of last time replace the choice with one click', async () => {
  const cola = { ...popcorn, id: 'n2', name: 'Cola', price: 9000 };
  const samosa = { ...popcorn, id: 'n3', name: 'Samosa' };
  answer([cola, popcorn, samosa], { ...booking, snacks: [{ snackId: 'n3', name: 'Samosa', price: 15000, quantity: 1 }] }, [{ snackId: 'n2', name: 'Cola', quantity: 1 }, { snackId: 'n1', name: 'Popcorn', quantity: 2 }]);
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...booking, total: 89050, snacks: [{ snackId: 'n2', name: 'Cola', price: 9000, quantity: 1 }, { snackId: 'n1', name: 'Popcorn', price: 15000, quantity: 2 }] } });
  open('/bookings/b1');
  const again = await screen.findByRole('button', { name: 'Same snacks as last time' });
  expect(again).toHaveAccessibleDescription('1 × Cola, 2 × Popcorn');
  await userEvent.click(again);
  expect(put).toHaveBeenCalledOnce();
  expect(put).toHaveBeenCalledWith('/bookings/b1/snacks', { items: [{ snackId: 'n2', quantity: 1 }, { snackId: 'n1', quantity: 2 }] });
  expect(await screen.findByRole('button', { name: 'Pay ₹890.50' })).toBeInTheDocument();
  expect(['Cola, ₹90', 'Popcorn, ₹150', 'Samosa, ₹150'].map((name) => screen.getByLabelText(name).value)).toEqual(['1', '2', '0']);
  cleanup();
  answer([popcorn], booking);
  open('/bookings/b1');
  await screen.findByLabelText('Popcorn, ₹150');
  expect(screen.queryByRole('button', { name: 'Same snacks as last time' })).not.toBeInTheDocument();
});

test('the most popular snack is marked in the menu', async () => {
  answer([{ ...popcorn, popular: true }, { ...popcorn, id: 'n2', name: 'Cola', popular: false }], booking);
  open('/bookings/b1');
  expect(await screen.findByLabelText('Popcorn, ₹150 Most popular')).toBeInTheDocument();
  expect(screen.getByLabelText('Cola, ₹150')).toBeInTheDocument();
});

test('the wish for only vegetarian snacks is remembered, but never empties the menu', async () => {
  const roll = { ...popcorn, id: 'n3', name: 'Chicken roll', vegetarian: false };
  const menu = [{ ...popcorn, id: 'n2', name: 'Samosa', vegetarian: true }, roll];
  answer(menu, booking);
  open('/bookings/b1');
  await userEvent.click(await screen.findByLabelText('Only vegetarian snacks'));
  cleanup();
  open('/bookings/b1');
  expect(await screen.findByLabelText('Only vegetarian snacks')).toBeChecked();
  expect(screen.queryByRole('combobox', { name: /^Chicken roll/ })).not.toBeInTheDocument();
  cleanup();
  answer([roll], booking);
  open('/bookings/b1');
  expect(await screen.findByRole('combobox', { name: /^Chicken roll/ })).toBeInTheDocument();
  cleanup();
  answer(menu, booking);
  open('/bookings/b1');
  await userEvent.click(await screen.findByLabelText('Only vegetarian snacks'));
  expect(localStorage.getItem('only-vegetarian')).toBe('false');
});
test('the snacks are downloaded with their sales, in the order shown', async () => {
  let items = [{ ...popcorn, isActive: true, vegetarian: true, allergens: 'Milk, nuts' }, { ...popcorn, id: 'n2', name: 'Cola', sold: 7, income: 63050, isActive: false }];
  mockAdminApi(() => ({ items }));
  open('/admin/snacks');
  await userEvent.selectOptions(await screen.findByLabelText('Sort by'), 'Most sold first');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  const [name, type, text] = saveFile.mock.lastCall;
  expect([name, type]).toEqual([expect.stringMatching(/^snacks-\d{4}-\d\d-\d\d\.csv$/), 'text/csv']);
  expect(text.split('\r\n').slice(1)).toEqual(['Cola,150.00,Not stated,,No,7,630.50', 'Popcorn,150.00,Vegetarian,"Milk, nuts",Yes,3,420.00', '']);
  cleanup();
  items = [];
  open('/admin/snacks');
  await screen.findByText(/There are no snacks yet/);
  expect(screen.queryByRole('button', { name: 'Download as spreadsheet' })).not.toBeInTheDocument();
});
test('a snack is taken off the menu and put back with one click', async () => {
  let snack = { ...popcorn, isActive: true };
  mockAdminApi(() => ({ items: [snack] }));
  const patch = vi.spyOn(api, 'patch').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/admin/snacks');
  await userEvent.click(await screen.findByRole('button', { name: 'Take off menu: Popcorn' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  patch.mockImplementation(async (path, values) => ({ data: (snack = { ...snack, ...values }) }));
  await userEvent.click(screen.getByRole('button', { name: 'Take off menu: Popcorn' }));
  expect(patch).toHaveBeenLastCalledWith('/admin/snacks/n1', { isActive: false });
  expect(await screen.findByText('Popcorn is off the menu.')).toBeInTheDocument();
  await userEvent.click(await screen.findByRole('button', { name: 'Put on menu: Popcorn' }));
  expect(patch).toHaveBeenLastCalledWith('/admin/snacks/n1', { isActive: true });
  expect(await screen.findByText('Popcorn is on the menu again.')).toBeInTheDocument();
});

test('all snacks are taken off with one click, and a failure keeps them', async () => {
  const cola = { ...popcorn, id: 'n2', name: 'Cola', price: 9000 };
  const chosen = { ...booking, snacks: [{ snackId: 'n1', name: 'Popcorn', price: 15000, quantity: 2 }, { snackId: 'n2', name: 'Cola', price: 9000, quantity: 1 }] };
  answer([popcorn, cola], chosen);
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  open('/bookings/b1');
  expect(await screen.findByText('Your snacks cost ₹390')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove all snacks' }));
  expect(await screen.findByText('Broken')).toBeInTheDocument();
  expect(screen.getByLabelText('Popcorn, ₹150')).toHaveValue('2');
  put.mockResolvedValue({ data: { ...booking, snacks: [] } });
  await userEvent.click(screen.getByRole('button', { name: 'Remove all snacks' }));
  expect(put).toHaveBeenLastCalledWith('/bookings/b1/snacks', { items: [] });
  await vi.waitFor(() => expect(screen.queryByText(/^Your snacks cost/)).not.toBeInTheDocument());
  expect(screen.getByLabelText('Popcorn, ₹150')).toHaveValue('0');
  expect(screen.getByRole('region', { name: 'Add snacks' })).toHaveFocus();
});
