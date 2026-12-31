import { Link } from 'react-router';
import { formatRuntime, isNewRelease } from '../../lib/format.js';
import Skeleton from '../ui/Skeleton.jsx';
import Poster from './Poster.jsx';
import Rating from './Rating.jsx';

export const movieGrid = 'grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-6';

export default function MovieCard({ movie }) {
  return (
    <article className="group relative">
      <Poster movie={movie} className="w-full ring-marquee transition-shadow group-hover:ring-2" />
      <h3 className="mt-3 text-2xl">
        {/* The stretched link makes the whole card clickable but is announced once. */}
        <Link to={`/movies/${movie.id}`} className="after:absolute after:inset-0">
          {movie.title}
        </Link>
      </h3>
      <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-haze">
        {isNewRelease(movie.releaseDate) && <strong className="text-marquee">New</strong>}
        <Rating value={movie.rating} />
        <span>{formatRuntime(movie.runtime)}</span>
        {movie.certificate && (
          <span>
            <span className="sr-only">Age rating </span>
            {movie.certificate}
          </span>
        )}
      </p>
      {movie.genres.length > 0 && <p className="text-sm text-haze">{movie.genres.slice(0, 2).join(', ')}</p>}
    </article>
  );
}

export function MovieCardsLoading({ count }) {
  return (
    <div role="status">
      <span className="sr-only">Loading movies</span>
      <div className={movieGrid}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index}>
            <Skeleton className="aspect-2/3" />
            <Skeleton className="mt-3 h-6 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
