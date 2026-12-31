import { useState } from 'react';
import { useUser } from '../context/user-context.js';

// Browsers that block storage throw; then nothing is kept.
function tryStorage(action) {
  try {
    return action(sessionStorage);
  } catch {
    return null;
  }
}

// Text that a signed-in customer typed but did not send. It lasts until the tab is closed, and nobody else who signs in here sees it.
export function useDraft(name) {
  const { user } = useUser();
  const key = `draft ${user.id} ${name}`;
  const [draft, setDraft] = useState(() => tryStorage((storage) => storage.getItem(key)));
  return {
    // What was found when the form opened, or null.
    draft,
    keep: (text) => tryStorage((storage) => storage.setItem(key, text)),
    forget() {
      tryStorage((storage) => storage.removeItem(key));
      setDraft(null);
    },
  };
}
