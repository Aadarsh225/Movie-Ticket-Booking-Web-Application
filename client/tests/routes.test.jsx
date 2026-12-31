import { act, cleanup, render, screen, within } from '@testing-library/react';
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
test('every page says when there is no connection, until it is back', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const change = (value) =>
    act(() => {
      online.mockReturnValue(value);
      window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    });
  open('/nowhere');
  await screen.findByText('Page not found');
  expect(screen.queryByText(/no internet connection/)).not.toBeInTheDocument();
  change(false);
  expect(screen.getByText(/no internet connection/).parentElement).toHaveAttribute('aria-live', 'polite');
  change(true);
  expect(screen.queryByText(/no internet connection/)).not.toBeInTheDocument();
});
test('a film can be searched for from an unknown address', async () => {
  open('/movie/night-train');
  await userEvent.type(await screen.findByLabelText('Search for a movie or actor'), 'night train{Enter}');
  expect(await screen.findByRole('heading', { level: 1, name: 'Movies' })).toBeInTheDocument();
  expect(screen.getByLabelText('Movie or actor')).toHaveValue('night train');
});
test('the end of a page leads back to its top, with the focus', async () => {
  open('/nowhere');
  await userEvent.click(await screen.findByRole('button', { name: 'Back to top' }));
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);
  expect(screen.getByRole('main')).toHaveFocus();
});
test('an announcement can be hidden, which another one does not follow', async () => {
  localStorage.removeItem('hidden-notice');
  const visit = (text) => {
    cleanup();
    mockApi(() => ({ items: [] }), text);
    open('/nowhere');
    return screen.findByText('Page not found');
  };
  await visit('Closed on Friday');
  await userEvent.click(await screen.findByRole('button', { name: 'Hide this announcement' }));
  expect(screen.queryByText('Closed on Friday')).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveFocus();
  await visit('Closed on Friday');
  expect(screen.queryByText('Closed on Friday')).not.toBeInTheDocument();
  await visit('Open again');
  expect(await screen.findByText('Open again')).toBeInTheDocument();
  localStorage.removeItem('hidden-notice');
});
