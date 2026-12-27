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

// Answers each address with a function of its URL; `httpError` makes a failure.
export function mockApi(answer) {
  return vi.spyOn(api, 'get').mockImplementation(async (url) => ({ data: await answer(new URL(url, 'http://api')) }));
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
  cinema: { id: 'k1', name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road' },
  movie: { id: 'm1', title: 'Night Train', posterUrl: null, runtime: 125, language: 'hi' },
};

export const seat = (label, extra) => ({ id: label, row: label[0], number: Number(label.slice(1)), category: 'standard', available: true, ...extra });
