import { useApi } from '../../lib/useApi.js';

// The administrator's message to every visitor. Pages that stay open pick up a change within a minute.
export default function Notice() {
  const { data } = useApi('/notice', { refreshMs: 60_000 });
  if (!data?.text) return null;
  return (
    <aside aria-label="Announcement" className="bg-marquee px-4 py-2 text-center font-semibold break-words text-ink print:hidden">
      {data.text}
    </aside>
  );
}
