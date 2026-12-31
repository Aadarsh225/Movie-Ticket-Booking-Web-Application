import { useState } from 'react';
import { useApi } from '../../lib/useApi.js';

const KEY = 'hidden-notice';

// Browsers that block storage throw here; the announcement is then hidden until the page is loaded again.
function readHidden() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

// The administrator's message to every visitor. Pages that stay open pick up a change within a minute.
export default function Notice() {
  const { data } = useApi('/notice', { refreshMs: 60_000 });
  // The text itself, so that another announcement is shown again.
  const [hidden, setHidden] = useState(readHidden);
  if (!data?.text || data.text === hidden) return null;

  function hide() {
    setHidden(data.text);
    try {
      localStorage.setItem(KEY, data.text);
    } catch {
      // Not remembered.
    }
    // The button goes, so the focus needs another place.
    document.getElementById('main').focus({ preventScroll: true });
  }

  return (
    <aside aria-label="Announcement" className="flex items-center justify-center gap-x-4 bg-marquee px-4 font-semibold text-ink print:hidden">
      <p className="min-w-0 py-2 text-center break-words">{data.text}</p>
      <button type="button" aria-label="Hide this announcement" onClick={hide} className="min-h-11 shrink-0 px-2 underline underline-offset-4 focus-visible:-outline-offset-4 focus-visible:outline-ink">
        Hide
      </button>
    </aside>
  );
}
