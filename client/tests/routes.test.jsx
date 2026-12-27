import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { clerk } from './clerk-mock.jsx';
import { mockApi } from './helpers.jsx';
import ErrorPage from '../src/pages/ErrorPage.jsx';
import { routes } from '../src/routes.jsx';

function open(path, table = routes) {
  render(<RouterProvider router={createMemoryRouter(table, { initialEntries: [path] })} />);
}

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));

beforeEach(() => {
  clerk.reset();
  mockApi(() => ({ items: [], page: 1, pages: 0, total: 0 }));
  window.scrollTo = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

test('the home page renders inside the site layout', async () => {
  open('/');
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
});

test('an unknown address leads back to the home page', async () => {
  open('/nowhere');
  expect(await screen.findByText('Page not found')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Go to the home page' }));
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
});

test('the menu button opens the navigation and following a link closes it', async () => {
  open('/nowhere');
  await userEvent.click(await screen.findByRole('button', { name: 'Menu' }));
  const toggle = screen.getByRole('button', { name: 'Close' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Home' }));
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
});

test('a crashing page shows the error page', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  function Broken() {
    throw new Error('boom');
  }
  open('/', [{ path: '/', element: <Broken />, errorElement: <ErrorPage /> }]);
  expect(await screen.findByRole('alert')).toHaveTextContent('This page stopped working');
  log.mockRestore();
});
