import { ClerkProvider } from '@clerk/react';
import { Outlet, useNavigate } from 'react-router';
import UserProvider from '../../context/UserProvider.jsx';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// Same values as the theme in index.css; Clerk derives shades and needs real colours.
const appearance = {
  cssLayerName: 'clerk',
  variables: {
    colorBackground: '#0a1228',
    colorForeground: '#f2f5fc',
    colorMutedForeground: '#a3b0d0',
    colorNeutral: '#f2f5fc',
    colorInput: '#14203f',
    colorInputForeground: '#f2f5fc',
    colorPrimary: '#d0213c',
    colorPrimaryForeground: '#f2f5fc',
    colorDanger: '#ff8090',
    colorSuccess: '#4fcf97',
    fontFamily: "'Sofia Sans Variable', system-ui, sans-serif",
  },
  // The button red is too dark for text on navy.
  elements: Object.fromEntries(['footerActionLink', 'formFieldAction', 'formResendCodeLink', 'profileSectionPrimaryButton', 'navbarButton'].map((name) => [name, { color: '#ff8090' }])),
};

// Lives inside the router so Clerk changes pages without reloading the site.
export default function AuthProvider() {
  const navigate = useNavigate();
  if (!publishableKey) throw new Error('Set VITE_CLERK_PUBLISHABLE_KEY in client/.env');

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/"
      appearance={appearance}
    >
      <UserProvider>
        <Outlet />
      </UserProvider>
    </ClerkProvider>
  );
}
