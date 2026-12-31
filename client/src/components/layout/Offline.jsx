import { useSyncExternalStore } from 'react';

function subscribe(onChange) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

// shortcut: the browser only knows whether there is a network, not whether it reaches the internet; ask the server if that ever confuses people.
export default function Offline() {
  const isOnline = useSyncExternalStore(subscribe, () => navigator.onLine);
  return (
    // Always there, because screen readers only announce changes inside an area they know.
    <div aria-live="polite">
      {!isOnline && <p className="bg-curtain-deep px-4 py-2 text-center font-semibold text-screen">You have no internet connection. What you see may be out of date.</p>}
    </div>
  );
}
