import { useSearchParams } from 'react-router';

// Keeps the search text, filters and page of a list in the address. Any change except a page change returns to page 1.
export function useListParams(names) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(names.map((name) => [name, params.get(name) ?? '']));
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);

  const write = (next) => new URLSearchParams(Object.entries(next).filter(([, value]) => value));
  return {
    values,
    page,
    query: String(write({ ...values, page })),
    change: (changes) => setParams(write({ ...values, ...changes })),
    goTo: (next) => setParams(write({ ...values, page: next })),
  };
}
