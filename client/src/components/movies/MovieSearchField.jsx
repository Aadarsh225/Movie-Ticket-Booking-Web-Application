import { useEffect, useId, useState } from 'react';
import { api } from '../../lib/api.js';
import Input from '../ui/Input.jsx';

const PAUSE = 250;

// Suggests film titles while someone types. They are an extra: without them the search works as usual.
export default function MovieSearchField(props) {
  const listId = useId();
  const [text, setText] = useState('');
  const [titles, setTitles] = useState([]);

  useEffect(() => {
    if (text.length < 2) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/movies?${new URLSearchParams({ q: text, limit: 5 })}`, { signal: controller.signal });
        if (!controller.signal.aborted) setTitles([...new Set(data.items.map((movie) => movie.title))]);
      } catch {
        // No suggestions this time.
      }
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  return (
    <>
      <Input name="q" type="search" maxLength={100} list={listId} autoComplete="off" onChange={(event) => setText(event.target.value.trim())} className="min-w-0 flex-1" {...props} />
      <datalist id={listId}>
        {titles.map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>
    </>
  );
}
