import { useEffect, useEffectEvent, useState } from 'react';
import { api, describeError } from './api.js';

// Loads a GET address. A result counts only for the request it belongs to, so old data never shows under a new address.
// With refreshMs the data is renewed quietly while the page is visible; onData receives every answer.
export function useApi(url, { refreshMs, onData } = {}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({});
  const request = `${attempt} ${url}`;
  const receive = useEffectEvent((data) => onData?.(data));

  useEffect(() => {
    const controller = new AbortController();
    let timer;

    async function load(isRefresh) {
      let stop = false;
      if (!isRefresh || !document.hidden) {
        try {
          const { data } = await api.get(url, { signal: controller.signal });
          if (controller.signal.aborted) return;
          setResult({ request, data });
          receive(data);
        } catch (failure) {
          if (controller.signal.aborted) return;
          const error = describeError(failure);
          // A brief failure while refreshing is not worth hiding the page for, but a missing resource is.
          stop = !isRefresh || error.status === 404;
          if (stop) setResult({ request, error });
        }
      }
      // Waiting for the answer first means slow requests never pile up.
      if (refreshMs && !stop) timer = setTimeout(() => load(true), refreshMs);
    }

    load(false);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, request, refreshMs]);

  const current = result.request === request;
  return {
    data: current ? result.data : undefined,
    error: current ? result.error : undefined,
    loading: !current,
    reload: () => setAttempt((count) => count + 1),
  };
}
