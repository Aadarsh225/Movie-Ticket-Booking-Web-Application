import { formatShowDay } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import Button from '../ui/Button.jsx';

const REMIND_MS = 14 * 24 * 60 * 60 * 1000;

// Asks about the film seen last while it is still fresh. Nothing when it is rated, or when it cannot be loaded.
export default function RateReminder() {
  const { data } = useApi('/me/films?show=unrated');
  const now = new Date();
  const film = data?.items[0];
  if (!film || now - new Date(film.lastSeen) > REMIND_MS) return null;
  return (
    <section aria-label="Rate a film" className="mx-auto mt-10 max-w-7xl px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl bg-midnight p-5">
        <div>
          <h2 className="text-3xl">How was {film.title}?</h2>
          <p className="mt-1 text-haze">You saw it on {formatShowDay(film.lastSeen)}. Your rating helps others choose.</p>
        </div>
        <Button variant="secondary" to={`/movies/${film.id}#reviews`}>
          Rate this film
        </Button>
      </div>
    </section>
  );
}
