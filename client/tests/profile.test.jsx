import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { deviceKeys } from '../src/lib/device.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

test('email choices are shown and saved, and a failure keeps them', async () => {
  mockApi(() => ({ id: 'u1', role: 'user', wantsReminders: true, wantsReviewRequests: false, wantsOpenings: true }));
  const patch = vi.spyOn(api, 'patch').mockRejectedValueOnce(httpError(500, 'ERROR', 'Something went wrong.'));
  open('/profile');
  const reminders = await screen.findByLabelText(/^A reminder/);
  expect(reminders).toBeChecked();
  expect(screen.getByLabelText('News that a film on my watchlist can be booked')).toBeChecked();
  expect(screen.getByLabelText(/^A request to rate/)).not.toBeChecked();
  await userEvent.click(reminders);
  const save = screen.getByRole('button', { name: 'Save email choices' });
  await userEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.');
  expect(reminders).not.toBeChecked();
  patch.mockResolvedValue({ data: {} });
  await userEvent.click(save);
  expect(patch).toHaveBeenLastCalledWith('/me', { wantsReminders: false, wantsReviewRequests: false, wantsOpenings: true });
  expect(await screen.findByText('Your email choices were saved.')).toBeInTheDocument();
});

test('the data is downloaded as a file, and a failure is explained', async () => {
  let answer = () => Promise.reject(httpError(429, 'RATE_LIMITED', 'Too many downloads.'));
  mockApi((url) => (url.pathname === '/me/data' ? answer() : { id: 'u1', role: 'user', wantsReminders: true, wantsReviewRequests: true }));
  open('/profile');
  const button = await screen.findByRole('button', { name: 'Download my data' });
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Too many downloads.');
  expect(saveFile).not.toHaveBeenCalled();
  answer = () => ({ profile: { name: 'Asha' } });
  await userEvent.click(button);
  expect(saveFile).toHaveBeenCalledWith('my-data.json', 'application/json', '{\n  "profile": {\n    "name": "Asha"\n  }\n}');
  expect(await screen.findByText('Your data was downloaded.')).toBeInTheDocument();
});
test('this device forgets every choice of this site after a question, and nothing of the sign-in service', async () => {
  // Each file that remembers something names its key like this.
  const sources = Object.values(import.meta.glob('../src/**/*.{js,jsx}', { query: '?raw', import: 'default', eager: true }));
  const keys = sources.filter((source) => source.includes('localStorage.setItem(KEY')).map((source) => source.match(/^const KEY = '(.+)';$/m)[1]);
  expect(keys.sort()).toEqual(deviceKeys);

  for (const key of [...deviceKeys, '__clerk_x']) localStorage.setItem(key, 'x');
  sessionStorage.setItem('draft u1 message', 'Hello');
  mockApi(() => ({ id: 'u1', role: 'user' }));
  open('/profile');
  await userEvent.click(await screen.findByRole('button', { name: 'Forget my choices' }));
  expect(localStorage).toHaveLength(deviceKeys.length + 1);
  await userEvent.click(screen.getByRole('button', { name: 'Forget choices' }));
  expect(await screen.findByText('This device has forgotten your choices.')).toBeInTheDocument();
  expect(Object.keys(localStorage)).toEqual(['__clerk_x']);
  expect(sessionStorage).toHaveLength(0);
  localStorage.clear();
});
