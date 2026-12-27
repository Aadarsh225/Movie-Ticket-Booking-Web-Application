import { useAuth } from '@clerk/react';
import { useEffect, useMemo, useState } from 'react';
import { api, describeError, setTokenSource } from '../lib/api.js';
import { UserContext } from './user-context.js';

// Clerk knows who is signed in; our API knows their role and stores them for bookings.
export default function UserProvider({ children }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({});
  const request = `${attempt} ${userId}`;

  useEffect(() => {
    setTokenSource(isSignedIn ? getToken : null);
  }, [isSignedIn, getToken]);

  useEffect(() => {
    if (!isSignedIn) return undefined;
    const controller = new AbortController();
    api.get('/me', { signal: controller.signal }).then(
      ({ data }) => setResult({ request, user: data }),
      (error) => {
        if (!controller.signal.aborted) setResult({ request, error: describeError(error) });
      },
    );
    return () => controller.abort();
  }, [isSignedIn, request]);

  const value = useMemo(() => {
    const reload = () => setAttempt((count) => count + 1);
    if (!isLoaded) return { status: 'loading', reload };
    if (!isSignedIn) return { status: 'signed-out', reload };
    // A result for another account or an earlier attempt does not count.
    if (result.request !== request) return { status: 'loading', reload };
    if (result.error) return { status: 'error', error: result.error, reload };
    return { status: 'ready', user: result.user, reload };
  }, [isLoaded, isSignedIn, request, result]);

  return <UserContext value={value}>{children}</UserContext>;
}
