import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { api } from '../src/lib/api.js';
import { routes } from '../src/routes.jsx';

export function open(path) {
  window.scrollTo = vi.fn();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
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
