import { createContext, useContext } from 'react';

export const UserContext = createContext(null);

// status is 'loading', 'signed-out', 'error' or 'ready'; user is set only when ready.
export function useUser() {
  const value = useContext(UserContext);
  if (!value) throw new Error('useUser must be used inside UserProvider');
  return value;
}
