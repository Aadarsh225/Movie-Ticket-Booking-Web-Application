import { useApi } from '../../lib/useApi.js';
import MovieCard, { movieGrid } from './MovieCard.jsx';

// For signed-in customers. An extra, so nothing appears while there are no films or after a failure.
export default function PickedForYou() {
  const { data } = useApi('/me/picks');
  if (!data?.items.length) return null;
  return (
    <section aria-label="Picked for you" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 className="text-4xl sm:text-5xl">Picked for you</h2>
      <p className="mt-2 mb-6 text-haze">In the genres of the films you have seen or saved.</p>
      <div className={movieGrid}>
        {data.items.map((movie) => (
          <MovieCard key={movie.id} movie={movie} />
        ))}
      </div>
    </section>
  );
}
