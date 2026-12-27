import { useApi } from '../../lib/useApi.js';
import MovieCard, { movieGrid } from './MovieCard.jsx';

// An extra: when there is nothing similar, or it cannot be loaded, the page simply ends without it.
export default function SimilarMovies({ movieId }) {
  const { data } = useApi(`/movies/${movieId}/similar`);
  if (!data?.items.length) return null;

  return (
    <section aria-labelledby="similar" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 id="similar" className="mb-6 text-4xl">
        Similar movies
      </h2>
      <div className={movieGrid}>
        {data.items.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
    </section>
  );
}
