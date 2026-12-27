import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '../src/routes.jsx';
import { clerk } from './clerk-mock.jsx';
import { mockApi } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));

function open(path) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  clerk.reset();
  mockApi(() => ({ items: [], page: 1, pages: 0, total: 0 }));
  window.scrollTo = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

test('a visitor can reach the sign-in form from the header', async () => {
  open('/');
  await userEvent.click(await screen.findByRole('link', { name: 'Sign in' }));
  expect(await screen.findByRole('form', { name: 'Sign in at /sign-in' })).toBeInTheDocument();
});

test('verification steps below the sign-up address stay on the sign-up page', async () => {
  open('/sign-up/verify-email-address');
  expect(await screen.findByRole('form', { name: 'Sign up at /sign-up' })).toBeInTheDocument();
});

test('a signed-in customer sees the account menu instead of the sign-in link', async () => {
  clerk.state.signedIn = true;
  open('/');
  expect(await screen.findByRole('button', { name: 'Open account menu' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
});

test('the form shows that it is loading', async () => {
  clerk.state.status = 'loading';
  open('/sign-in');
  expect(await screen.findByRole('status')).toHaveTextContent('Loading the form');
});

test('a failed sign-in service is explained', async () => {
  clerk.state.status = 'failed';
  open('/sign-in');
  expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in is unavailable');
});

test('Clerk navigates through the router and returns home after logout', async () => {
  const router = open('/sign-in');
  await screen.findByRole('form');
  expect(clerk.props.afterSignOutUrl).toBe('/');
  await act(() => clerk.props.routerPush('/sign-up'));
  expect(router.state.location.pathname).toBe('/sign-up');
});

test('a signed-in customer reaches their profile from the header', async () => {
  clerk.state.signedIn = true;
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { items: [], page: 1, pages: 0, total: 0 }));
  open('/');
  await userEvent.click(await screen.findByRole('link', { name: 'Profile' }));
  expect(await screen.findByRole('region', { name: 'Account settings at /profile' })).toBeInTheDocument();
});

test('signing out on the profile page leads home', async () => {
  clerk.state.signedIn = true;
  mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'user' } : { items: [], page: 1, pages: 0, total: 0 }));
  const router = open('/profile');
  await screen.findByRole('region', { name: 'Account settings at /profile' });
  act(() => clerk.signOut());
  expect(await screen.findByRole('heading', { level: 1, name: 'The best seat is still free' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/');
});

test('a visitor has no profile link and cannot open the page', async () => {
  const router = open('/profile/security');
  expect(await screen.findByRole('form', { name: 'Sign in at /sign-in' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Profile' })).not.toBeInTheDocument();
  expect(new URLSearchParams(router.state.location.search).get('redirect_url')).toMatch(/\/profile\/security$/);
});
