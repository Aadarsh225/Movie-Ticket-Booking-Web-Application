import { useState } from 'react';

const KEY = 'city';

// Browsers that block storage throw here; the choice then lasts until the page is left.
function read() {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

// The customer's city, remembered on this device. Empty means all cities.
export function useCity() {
  const [city, setCity] = useState(read);

  function choose(next) {
    setCity(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Not remembered.
    }
  }

  return [city, choose];
}

// Options for a city field. A remembered city stays visible even when nothing on the page is in it.
export const cityOptions = (cities, city) => [['', 'All cities'], ...[...new Set([...cities, city].filter(Boolean))].sort().map((name) => [name, name])];
