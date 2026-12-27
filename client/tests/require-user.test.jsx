import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import AuthProvider from '../src/components/auth/AuthProvider.jsx';
import RequireUser from '../src/components/auth/RequireUser.jsx';
import { api, setTokenSource } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockApi } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => {
  vi.restoreAllMocks();
  setTokenSource(null);
});

const SignInPage = () => <p>Sign-in page {new URLSearchParams(useLocation().search).get('redirect_url')}</p>;

function open(path) {
  const table = [
    {
      element: <AuthProvider />,
      children: [
        { path: '/sign-in', element: <SignInPage /> },
        { element: <RequireUser />, children: [{ path: '/mine', element: <p>Customer page</p> }] },
        { element: <RequireUser admin />, children: [{ path: '/admin', element: <p>Admin page</p> }] },
      ],
    },
  ];
  render(<RouterProvider router={createMemoryRouter(table, { initialEntries: [path] })} />);
}

test.each(['/mine?tab=past', '/admin'])('a visitor to %s signs in first and can return', async (path) => {
  const get = mockApi(() => ({}));
  open(path);
  expect(await screen.findByText(`Sign-in page ${window.location.origin}${path}`)).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});

test.each([
  ['user', '/mine', 'Customer page'],
  ['admin', '/mine', 'Customer page'],
  ['admin', '/admin', 'Admin page'],
  ['user', '/admin', 'Administrators only'],
])('role %s opening %s sees "%s"', async (role, path, text) => {
  clerk.state.signedIn = true;
  mockApi(() => ({ id: 'u1', role }));
  open(path);
  expect(await screen.findByText(text)).toBeInTheDocument();
  if (text !== 'Admin page') expect(screen.queryByText('Admin page')).not.toBeInTheDocument();
});

test('nothing protected appears while the account is being checked', async () => {
  clerk.state.signedIn = true;
  mockApi(() => new Promise(() => {}));
  open('/admin');
  expect(await screen.findByText('Checking your account')).toBeInTheDocument();
  expect(screen.queryByText('Admin page')).not.toBeInTheDocument();
});

test('an account that cannot be loaded can be retried', async () => {
  clerk.state.signedIn = true;
  const get = mockApi(() => Promise.reject(httpError(500, 'X', 'Broken')));
  open('/mine');
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  get.mockRestore();
  mockApi(() => ({ id: 'u1', role: 'user' }));
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Customer page')).toBeInTheDocument();
});

test('requests carry the current token only while signed in', async () => {
  const seen = [];
  const adapter = async (config) => {
    seen.push(config.headers.Authorization);
    return { data: {}, status: 200, headers: {}, config };
  };
  setTokenSource(async () => 'abc');
  await api.get('/x', { adapter });
  setTokenSource(null);
  await api.get('/x', { adapter });
  expect(seen).toEqual(['Bearer abc', undefined]);
});
