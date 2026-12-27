import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import ToastProvider from '../src/context/ToastProvider.jsx';
import { api } from '../src/lib/api.js';
import { routes } from '../src/routes.jsx';

export function open(path) {
  window.scrollTo = vi.fn();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  );
  return router;
}

// Answers each address with a function of its URL; `httpError` makes a failure. Every page asks for the announcement, so that is answered here.
export function mockApi(answer, notice = '') {
  return vi.spyOn(api, 'get').mockImplementation(async (url) => ({ data: url === '/notice' ? { text: notice } : await answer(new URL(url, 'http://api')) }));
}

export function httpError(status, code = 'ERROR', message = 'Failed') {
  return Object.assign(new Error(message), { response: { status, data: { error: { code, message } } } });
}

export const movie = {
  id: 'm1',
  title: 'Night Train',
  overview: 'A quiet journey goes wrong.',
  genres: ['Drama', 'Thriller'],
  runtime: 125,
  language: 'hi',
  releaseDate: '2026-12-01',
  rating: 7.84,
  posterUrl: 'https://img.example/p.jpg',
  backdropUrl: null,
  trailerUrl: null,
  cast: [],
};

export const show = {
  id: 's1',
  startsAt: '2027-01-10T13:00:00.000Z',
  endsAt: '2027-01-10T15:05:00.000Z',
  prices: { standard: 20000, premium: 30050, recliner: 45000 },
  screen: { id: 'c1', name: 'Screen 1' },
  seatCount: 100,
  takenSeats: 0,
  cinema: { id: 'k1', name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road' },
  movie: { id: 'm1', title: 'Night Train', posterUrl: null, runtime: 125, language: 'hi' },
};

export const seat = (label, extra) => ({ id: label, row: label[0], number: Number(label.slice(1)), category: 'standard', available: true, ...extra });

export const booking = {
  id: 'b1',
  reference: 'ABCD2345',
  showId: 's1',
  status: 'pending',
  total: 50050,
  secondsLeft: 600,
  canCancel: true,
  movieTitle: 'Night Train',
  moviePosterUrl: null,
  cinemaName: 'Regal',
  cinemaAddress: '1 Main Road, Bhubaneswar',
  screenName: 'Screen 1',
  startsAt: '2099-01-10T13:00:00.000Z',
  seats: [
    { label: 'A10', category: 'premium', price: 30050 },
    { label: 'A2', category: 'standard', price: 20000 },
  ],
  snacks: [],
};

export const page = (items, pages = 1) => ({ items, page: 1, pages, total: items.length });

// Answers /me as an administrator and everything else with `answer`.
export const mockAdminApi = (answer, notice) => mockApi((url) => (url.pathname === '/me' ? { id: 'u1', role: 'admin' } : answer(url)), notice);

export const adminShow = { ...show, seatCount: 126, soldSeats: 23 };
