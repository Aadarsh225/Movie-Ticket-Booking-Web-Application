import { useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useUser } from '../../context/user-context.js';
import Button from '../ui/Button.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../ui/StateMessage.jsx';

// Guards the pages nested below it. The API makes the real decision; this only shows the right page.
export default function RequireUser({ admin = false }) {
  const { status, user, error, reload } = useUser();
  const { pathname, search } = useLocation();
  const [wasSignedIn, setWasSignedIn] = useState(false);
  if (status === 'ready' && !wasSignedIn) setWasSignedIn(true);

  if (status === 'loading') {
    return (
      <div role="status" className="mx-auto max-w-4xl px-4 py-12">
        <span className="sr-only">Checking your account</span>
        <Skeleton className="h-96" />
      </div>
    );
  }
  // Signing out on this page ends at the home page rather than asking to sign in again.
  if (status === 'signed-out' && wasSignedIn) return <Navigate to="/" replace />;
  if (status === 'signed-out') {
    const returnTo = new URLSearchParams({ redirect_url: `${window.location.origin}${pathname}${search}` });
    return <Navigate to={`/sign-in?${returnTo}`} replace />;
  }
  if (status === 'error') return <ErrorState page title="Your account could not be loaded" message={error.message} onRetry={reload} />;
  if (admin && user.role !== 'admin') {
    return (
      <EmptyState page title="Administrators only" message="Your account does not have access to this page.">
        <Button to="/">Go to the home page</Button>
      </EmptyState>
    );
  }
  return <Outlet />;
}
