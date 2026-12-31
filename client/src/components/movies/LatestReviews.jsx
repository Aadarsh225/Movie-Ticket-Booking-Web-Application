import { Link } from 'react-router';
import { useApi } from '../../lib/useApi.js';
import Stars from './Stars.jsx';

// An extra: nothing appears without good reviews or when they cannot be loaded.
export default function LatestReviews() {
  const { data } = useApi('/reviews/latest');
  if (!data?.items.length) return null;

  return (
    <section aria-label="What viewers say" className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
      <h2 className="mb-6 text-4xl sm:text-5xl">What viewers say</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((review) => (
          <li key={review.id} className="relative rounded-xl bg-midnight p-5 hover:bg-velvet">
            <h3 className="text-2xl">
              <Link to={`/movies/${review.movie.id}`} className="after:absolute after:inset-0">
                {review.movie.title}
              </Link>
            </h3>
            <Stars rating={review.rating} />
            <p className="mt-2 line-clamp-4 wrap-anywhere">{review.text}</p>
            <p className="mt-2 text-haze">{review.author}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
