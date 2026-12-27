import { useEffect, useState } from 'react';
import { api, describeError } from './api.js';

// Loads a GET address. A result counts only for the request it belongs to, so old data never shows under a new address.
export function useApi(url) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({});
  const request = `${attempt} ${url}`;

  useEffect(() => {
    const controller = new AbortController();
    api.get(url, { signal: controller.signal }).then(
      ({ data }) => setResult({ request, data }),
      (error) => {
        if (!controller.signal.aborted) setResult({ request, error: describeError(error) });
      },
    );
    return () => controller.abort();
  }, [url, request]);

  const current = result.request === request;
  return {
    data: current ? result.data : undefined,
    error: current ? result.error : undefined,
    loading: !current,
    reload: () => setAttempt(attempt + 1),
  };
}
