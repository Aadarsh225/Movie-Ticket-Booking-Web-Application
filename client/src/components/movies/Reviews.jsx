import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useToast } from '../../context/toast-context.js';
import { useUser } from '../../context/user-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import Input from '../ui/Input.jsx';
import Pagination from '../ui/Pagination.jsx';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';
import ReportReview from './ReportReview.jsx';
import Stars from './Stars.jsx';

// Five stars first, as people expect. The bars only repeat the numbers beside them.
function StarCounts({ stars, total }) {
  return (
    <ul aria-label="Reviews by stars" className="mt-4 max-w-sm space-y-1.5">
      {[5, 4, 3, 2, 1].map((rating) => (
        <li key={rating} className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-sm">
            {rating} {rating === 1 ? 'star' : 'stars'}
          </span>
          <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-velvet">
            <span className="block h-full rounded-full bg-marquee" style={{ width: `${(stars[rating - 1] / total) * 100}%` }} />
          </span>
          <span className="w-10 shrink-0 text-right text-sm text-haze">{stars[rating - 1]}</span>
        </li>
      ))}
    </ul>
  );
}

const orders = [
  ['newest', 'Newest first'],
  ['highest', 'Highest rating first'],
  ['lowest', 'Lowest rating first'],
];

// Radio buttons underneath, so the keyboard and screen readers work as usual.
function StarPicker({ value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">Your rating</legend>
      <div className="flex">
        {[1, 2, 3, 4, 5].map((star) => (
          <label key={star} className={`flex size-11 cursor-pointer items-center justify-center rounded-md text-3xl has-focus-visible:outline-3 has-focus-visible:outline-marquee ${star <= value ? 'text-marquee' : 'text-seam hover:text-haze'}`}>
            <input type="radio" name="rating" value={star} required checked={star === value} onChange={() => onChange(star)} className="sr-only" />
            <span aria-hidden="true">★</span>
            <span className="sr-only">
              {star} {star === 1 ? 'star' : 'stars'}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ReviewForm({ movieId, review, onChanged }) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [deleting, setDeleting] = useState(false);
  const { busy, error, submit } = useSubmit();

  async function save(event) {
    event.preventDefault();
    const text = new FormData(event.currentTarget).get('text');
    if (await submit(() => api.put(`/movies/${movieId}/review`, { rating, text }))) onChanged('Your review was saved.');
  }

  return (
    <form onSubmit={save} className="mt-6 max-w-2xl space-y-4 rounded-xl bg-midnight p-5">
      <StarPicker value={rating} onChange={setRating} />
      <Input label="Your review" name="text" multiline rows={4} maxLength={1000} hint="Optional. Your first name is shown with it." defaultValue={review?.text} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" loading={busy}>
          Save review
        </Button>
        {review && (
          <Button variant="quiet" onClick={() => setDeleting(true)}>
            Delete review
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        title="Delete your review?"
        message="Your rating and text will be removed."
        confirmLabel="Delete"
        send={() => api.delete(`/movies/${movieId}/review`)}
        onClose={() => setDeleting(false)}
        onDone={() => onChanged('Your review was deleted.')}
      />
    </form>
  );
}

// Only for signed-in customers; shows nothing when it cannot be loaded, because the reviews matter more.
function OwnReview({ movieId, onChanged }) {
  const { data, reload } = useApi(`/movies/${movieId}/review`);
  if (!data) return null;
  if (!data.canReview) return <p className="mt-3 text-haze">You can review this film after watching it with a ticket from this site.</p>;

  function finish(message) {
    reload();
    onChanged(message);
  }
  return <ReviewForm movieId={movieId} review={data.review} onChanged={finish} />;
}

export default function Reviews({ movieId }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('newest');
  // The totals stay in place while another page or order is loading, so the field in use does not vanish.
  const [totals, setTotals] = useState(null);
  const { data, error, reload } = useApi(`/movies/${movieId}/reviews?${new URLSearchParams({ sort, page })}`, { onData: setTotals });
  const { status, user } = useUser();
  const notify = useToast();
  const [removing, setRemoving] = useState(null);
  const [reporting, setReporting] = useState(null);
  const { hash, pathname } = useLocation();
  const isWanted = hash === '#reviews';

  // The page arrives in parts, so the browser cannot find this heading by itself. The email that asks for a review links here.
  useEffect(() => {
    if (isWanted) document.getElementById('reviews').scrollIntoView();
  }, [isWanted, data]);

  function refresh(message) {
    notify(message);
    setPage(1);
    reload();
  }

  return (
    // A full screen tall, so the heading reaches the top even before the films below have loaded.
    <section aria-labelledby="reviews" className={`mx-auto max-w-7xl px-4 pt-14 sm:px-6 ${isWanted ? 'min-h-dvh' : ''}`}>
      <h2 id="reviews" className="text-4xl">
        Reviews
      </h2>
      {totals?.total > 0 && (
        <>
          <p className="mt-3">
            {totals.average.toFixed(1)} out of 5 from {totals.total} {totals.total === 1 ? 'review' : 'reviews'}
          </p>
          <StarCounts stars={totals.stars} total={totals.total} />
        </>
      )}
      {user && <OwnReview movieId={movieId} onChanged={refresh} />}
      {status === 'signed-out' && (
        <p className="mt-3">
          Have you seen it?{' '}
          <Link to={`/sign-in?${new URLSearchParams({ redirect_url: `${window.location.origin}${pathname}#reviews` })}`} className="font-semibold text-marquee underline underline-offset-4">
            Sign in to rate it
          </Link>
        </p>
      )}
      {totals?.total > 1 && (
        <Select
          label="Sort reviews"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value);
            setPage(1);
          }}
          options={orders}
          className="mt-6 max-w-xs"
        />
      )}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!data && !error && <Skeleton className="mt-6 h-32" />}
      {data?.total === 0 && <p className="mt-3 text-haze">Nobody has reviewed this film yet.</p>}
      {data?.items.length > 0 && (
        <ul className="mt-6 max-w-2xl divide-y divide-velvet">
          {data.items.map((review) => (
            <li key={review.id} className="py-5">
              <p className="flex flex-wrap items-center gap-x-3">
                <Stars rating={review.rating} />
                <span className="font-semibold">{review.author}</span>
                <span className="text-sm text-haze">{formatReleaseDate(indianDate(review.createdAt))}</span>
              </p>
              {review.text && <p className="mt-2 break-words whitespace-pre-line">{review.text}</p>}
              {user?.role === 'user' && (
                <Button variant="quiet" className="mt-1 -ml-5" aria-label={`Report the review by ${review.author}`} onClick={() => setReporting(review)}>
                  Report
                </Button>
              )}
              {user?.role === 'admin' && (
                <Button variant="quiet" className="mt-1 -ml-5" aria-label={`Remove the review by ${review.author}`} onClick={() => setRemoving(review)}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={page} pages={data.pages} onChange={setPage} />}
      <ReportReview review={reporting} onClose={() => setReporting(null)} />
      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this review?"
        message={`The review by ${removing?.author} will be deleted for everyone.`}
        confirmLabel="Remove review"
        send={() => api.delete(`/admin/reviews/${removing.id}`)}
        onClose={() => setRemoving(null)}
        onDone={() => refresh('The review was removed.')}
      />
    </section>
  );
}
