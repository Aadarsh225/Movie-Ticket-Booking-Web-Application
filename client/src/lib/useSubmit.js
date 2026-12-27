import { useState } from 'react';
import { describeError } from './api.js';

// Sends a change. `submit` returns the answer, or undefined after a failure, which `error` then describes.
export function useSubmit() {
  const [state, setState] = useState({ busy: false });

  async function submit(send) {
    setState({ busy: true });
    try {
      const { data } = await send();
      setState({ busy: false });
      return data;
    } catch (failure) {
      setState({ busy: false, error: describeError(failure) });
      return undefined;
    }
  }

  return { ...state, submit };
}
