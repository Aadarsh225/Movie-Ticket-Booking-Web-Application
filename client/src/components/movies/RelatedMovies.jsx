import { useId } from 'react';
import { useApi } from '../../lib/useApi.js';
import MovieCard, { movieGrid } from './MovieCard.jsx';

// An extra: when the list at `path` is empty or cannot be loaded, the page simply goes on without it.
export default function RelatedMovies({ path, title }) {
  const headingId = useId();
  const { data } = useApi(path);
  if (!data?.items.length) return null;

  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 id={headingId} className="mb-6 text-4xl">
        {title}
      </h2>
      <div className={movieGrid}>
        {data.items.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
    </section>
  );
}
