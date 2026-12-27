// Stand-in for @clerk/react: tests set `state` instead of contacting Clerk.
const initial = { status: 'ready', signedIn: false };
export const clerk = {
  state: { ...initial },
  props: null,
  reset() {
    this.state = { ...initial };
    this.props = null;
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
  const { status, signedIn } = clerk.state;
  return { isLoaded: status === 'ready', isSignedIn: signedIn, userId: signedIn ? 'user_1' : null, getToken };
}
