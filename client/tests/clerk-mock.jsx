// Stand-in for @clerk/react: tests set `state` instead of contacting Clerk.
import { useSyncExternalStore } from 'react';

const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const initial = { status: 'ready', signedIn: false };
export const clerk = {
  state: { ...initial },
  props: null,
  reset() {
    this.state = { ...initial };
    this.props = null;
  },
  // Announces the change to the page, as Clerk does.
  signOut() {
    this.state = { ...this.state, signedIn: false };
    listeners.forEach((listener) => listener());
  },
};

export function ClerkProvider({ children, ...props }) {
  clerk.props = props;
  return children;
}
export function Show({ when, children }) {
  const { status, signedIn } = clerk.state;
  return status === 'ready' && (when === 'signed-in') === signedIn ? children : null;
}
export const ClerkLoading = ({ children }) => (clerk.state.status === 'loading' ? children : null);
export const ClerkFailed = ({ children }) => (clerk.state.status === 'failed' ? children : null);
export const SignIn = ({ path }) => (clerk.state.status === 'ready' ? <form aria-label={`Sign in at ${path}`} /> : null);
export const SignUp = ({ path }) => (clerk.state.status === 'ready' ? <form aria-label={`Sign up at ${path}`} /> : null);
export const UserButton = () => <button>Open account menu</button>;

const getToken = async () => 'token-1';
export function useAuth() {
  const { status, signedIn } = useSyncExternalStore(subscribe, () => clerk.state);
  return { isLoaded: status === 'ready', isSignedIn: signedIn, userId: signedIn ? 'user_1' : null, getToken };
}
export const UserProfile = ({ path }) => <section aria-label={`Account settings at ${path}`} />;
