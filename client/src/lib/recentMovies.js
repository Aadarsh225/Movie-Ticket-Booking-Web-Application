const KEY = 'recent-movies';
const MAX = 5;

// Kept only on this device. Browsers that block storage throw here, and then nothing is remembered.
export function readRecent() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Not remembered.
  }
}

export const forgetMovie = (id) => write(readRecent().filter((movie) => movie.id !== id));
export const forgetAll = () => write([]);

// Only what a card shows. The latest film comes first.
export function rememberMovie({ id, title, genres, runtime, releaseDate, rating, certificate, posterUrl }) {
  write([{ id, title, genres, runtime, releaseDate, rating, certificate, posterUrl }, ...readRecent().filter((movie) => movie.id !== id)].slice(0, MAX));
}
