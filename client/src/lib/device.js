// Everything this site keeps in the browser until it is cleared. A test compares it with the code.
export const deviceKeys = ['city', 'favourite-cinemas', 'hidden-notice', 'only-vegetarian', 'recent-movies', 'seats-together'];

// Leaves alone what the sign-in service keeps here.
export function forgetDevice() {
  try {
    for (const key of deviceKeys) localStorage.removeItem(key);
    // Text that was typed but not sent.
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('draft ')) sessionStorage.removeItem(key);
  } catch {
    // A browser that blocks storage remembers nothing.
  }
}
