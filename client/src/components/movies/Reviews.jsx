import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useToast } from '../../context/toast-context.js';
import { useUser } from '../../context/user-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { useDraft } from '../../lib/useDraft.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';
import Input from '../ui/Input.jsx';
import Pagination from '../ui/Pagination.jsx';
import SearchForm from '../ui/SearchForm.jsx';
import Select from '../ui/Select.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';
import ReplyReview from './ReplyReview.jsx';
import ReportReview from './ReportReview.jsx';
import ReviewItem from './ReviewItem.jsx';
import StarPicker from './StarPicker.jsx';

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

// A share of fewer reviews says little.
const MIN_FOR_SHARE = 5;

const orders = [
  ['newest', 'Newest first'],
  ['helpful', 'Most helpful first'],
  ['highest', 'Highest rating first'],
  ['lowest', 'Lowest rating first'],
];

function ReviewForm({ movieId, review, onChanged }) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [deleting, setDeleting] = useState(false);
  const { busy, error, submit } = useSubmit();
  const { draft, keep, forget } = useDraft(`review ${movieId}`);

  function finish(message) {
    forget();
    onChanged(message);
  }

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { rating, text: data.get('text'), spoiler: data.has('spoiler') };
    if (await submit(() => api.put(`/movies/${movieId}/review`, values))) finish('Your review was saved.');
  }

  return (
    <form onSubmit={save} className="mt-6 max-w-2xl space-y-4 rounded-xl bg-midnight p-5">
      <StarPicker legend="Your rating" value={rating} onChange={setRating} />
      <Input label="Your review" name="text" multiline rows={4} maxLength={1000} hint={draft ? 'This is what you typed before. It is not saved yet.' : 'Optional. Your first name is shown with it.'} defaultValue={draft ?? review?.text} onChange={(event) => keep(event.target.value)} />
      <Checkbox label="My review gives away the story" name="spoiler" defaultChecked={review?.spoiler} />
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
        onDone={() => finish('Your review was deleted.')}
      />
    </form>
  );
}

// Only for signed-in customers; shows nothing when it cannot be loaded, because the reviews matter more.
function OwnReview({ movieId, onLoaded, onChanged }) {
  const { data, reload } = useApi(`/movies/${movieId}/review`, { onData: onLoaded });
  if (!data) return null;
  if (!data.canReview) return <p className="mt-3 text-haze">You can review this film after watching it with a ticket from this site.</p>;

  function finish(message) {
    reload();
    onChanged(message);
  }
  return (
    <>
      {data.lastSeen && <p className="mt-3">You last saw this film on {formatReleaseDate(indianDate(data.lastSeen))}.</p>}
      <ReviewForm movieId={movieId} review={data.review} onChanged={finish} />
    </>
  );
}

export default function Reviews({ movieId }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('newest');
  const [rating, setRating] = useState('');
  const [withText, setWithText] = useState(false);
  const [q, setQ] = useState('');
  // The totals stay in place while another page or order is loading, so the field in use does not vanish.
  const [totals, setTotals] = useState(null);
  const { data, error, reload } = useApi(`/movies/${movieId}/reviews?${new URLSearchParams({ sort, ...(rating && { rating }), ...(withText && { text: true }), ...(q && { q }), page })}`, { onData: setTotals });
  const { status, user } = useUser();
  const [own, setOwn] = useState(null);
  const notify = useToast();
  const [removing, setRemoving] = useState(null);
  const [reporting, setReporting] = useState(null);
  const [replying, setReplying] = useState(null);
  const { hash, pathname } = useLocation();
  const isWanted = hash === '#reviews';

  // The page arrives in parts, so the browser cannot find this heading by itself. The email that asks for a review links here.
  useEffect(() => {
    if (isWanted) document.getElementById('reviews').scrollIntoView();
  }, [isWanted, data]);

  const rememberVote = (id, isHelpful) => setOwn((latest) => ({ ...latest, voted: isHelpful ? [...latest.voted, id] : latest.voted.filter((other) => other !== id) }));

  function refresh(message) {
    notify(message);
    setPage(1);
    reload();
  }

  function finishReply({ reply }) {
    setReplying(null);
    notify(reply ? 'The reply was saved.' : 'The reply was removed.');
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
          {totals.total >= MIN_FOR_SHARE && <p className="text-haze">{Math.round(((totals.stars[3] + totals.stars[4]) / totals.total) * 100)}% gave 4 or 5 stars</p>}
          <StarCounts stars={totals.stars} total={totals.total} />
        </>
      )}
      {user && <OwnReview movieId={movieId} onLoaded={setOwn} onChanged={refresh} />}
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
      {totals?.total > 1 && (
        <Select
          label="Reviews with"
          value={rating}
          onChange={(event) => {
            setRating(event.target.value);
            setPage(1);
          }}
          options={[['', 'Any number of stars'], ...[5, 4, 3, 2, 1].map((number) => [String(number), `${number} ${number === 1 ? 'star' : 'stars'} (${totals.stars[number - 1]})`])]}
          className="mt-4 max-w-xs"
        />
      )}
      {(q || totals?.written > 1) && (
        <SearchForm
          label="Word in a review"
          value={q}
          onSearch={(text) => {
            setQ(text);
            setPage(1);
          }}
          className="mt-4"
        />
      )}
      {/* Only when it would leave some reviews and not all of them. */}
      {(withText || (totals?.written > 0 && totals.written < totals.total)) && (
        <Checkbox
          label="Only reviews with a text"
          checked={withText}
          onChange={(event) => {
            setWithText(event.target.checked);
            setPage(1);
          }}
        />
      )}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!data && !error && <Skeleton className="mt-6 h-32" />}
      {data?.total === 0 && <p className="mt-3 text-haze">Nobody has reviewed this film yet.</p>}
      {data?.total > 0 && data.items.length === 0 && <p className="mt-6 text-haze">{q ? `No review ${rating ? 'with this number of stars ' : ''}has this in its text.` : `No review has this number of stars${withText ? ' and a text' : ''}.`}</p>}
      {data?.items.length > 0 && (
        <ul className="mt-6 max-w-2xl divide-y divide-velvet">
          {data.items.map((review) => (
            <ReviewItem key={review.id} review={review} role={user?.role} own={own} onVoted={(isHelpful) => rememberVote(review.id, isHelpful)} onReport={() => setReporting(review)} onReply={() => setReplying(review)} onRemove={() => setRemoving(review)} />
          ))}
        </ul>
      )}
      {data && <Pagination page={page} pages={data.pages} onChange={setPage} />}
      <ReplyReview review={replying} onClose={() => setReplying(null)} onSaved={finishReply} />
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
