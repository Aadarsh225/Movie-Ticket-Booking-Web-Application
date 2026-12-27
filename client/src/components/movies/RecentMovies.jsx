import { useState } from 'react';
import { forgetAll, readRecent } from '../../lib/recentMovies.js';
import Button from '../ui/Button.jsx';
import MovieCard, { movieGrid } from './MovieCard.jsx';

export default function RecentMovies() {
  const [movies, setMovies] = useState(readRecent);
  if (movies.length === 0) return null;

  function clear() {
    forgetAll();
    setMovies([]);
  }

  return (
    <section aria-label="Recently viewed" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <h2 className="text-4xl sm:text-5xl">Recently viewed</h2>
        <Button variant="quiet" aria-label="Clear recently viewed" onClick={clear}>
          Clear
        </Button>
      </div>
      <div className={movieGrid}>
        {movies.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
    </section>
  );
}
