import { useState } from 'react';

const KEY = 'favourite-cinemas';

// Browsers that block storage throw here; the choice then lasts until the page is left.
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

// The ids of the customer's favourite cinemas, remembered on this device like the city.
export function useFavourites() {
  const [ids, setIds] = useState(read);

  function toggle(id) {
    const next = ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
    setIds(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Not remembered.
    }
  }

  return [ids, toggle];
}

// Favourites first; otherwise the order stays as it is.
export const favouritesFirst = (cinemas, ids) => cinemas.toSorted((a, b) => ids.includes(b.id) - ids.includes(a.id));
