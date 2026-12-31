import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import ReplyReview from '../../components/movies/ReplyReview.jsx';
import Stars from '../../components/movies/Stars.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { formatReleaseDate, indianDate } from '../../lib/format.js';
import { reportReasons } from '../../lib/report-reasons.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';
import { useSubmit } from '../../lib/useSubmit.js';

const linkClass = 'font-semibold text-marquee underline underline-offset-4';

// "Offensive or hateful (2), Advertising or spam"
function describeReasons(reasons) {
  return Object.entries(reportReasons)
    .map(([reason, label]) => [label, reasons.filter((other) => other === reason).length])
    .filter(([, times]) => times > 0)
    .map(([label, times]) => (times > 1 ? `${label} (${times})` : label))
    .join(', ');
}

function StaffReview({ review, onKept, onReply, onRemove }) {
  const { busy, error, submit } = useSubmit();
  const { movie, user, reasons } = review;

  async function keep() {
    if (await submit(() => api.post(`/admin/reviews/${review.id}/keep`))) onKept();
  }

  return (
    <li className="rounded-xl bg-midnight p-5">
      {reasons.length > 0 && (
        <p className="mb-2 text-marquee">
          {reasons.length} {reasons.length === 1 ? 'report' : 'reports'}: {describeReasons(reasons)}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-3">
        <Stars rating={review.rating} />
        <Link to={`/movies/${movie.id}#reviews`} className={linkClass}>
          {movie.title}
        </Link>
        <span>
          by{' '}
          <Link to={`/admin/users/${user.id}`} className={linkClass}>
            {user.name}
          </Link>
        </span>
        <span className="text-sm text-haze">{formatReleaseDate(indianDate(review.createdAt))}</span>
      </p>
      <p className="mt-2 break-words whitespace-pre-line">{review.text || <span className="text-haze">Stars only, without a text.</span>}</p>
      {review.reply && <p className="mt-3 border-l-4 border-marquee pl-4 break-words whitespace-pre-line">{review.reply}</p>}
      {error && (
        <p role="alert" className="mt-3 text-blush">
          {error.message}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {reasons.length > 0 && (
          <Button variant="secondary" loading={busy} aria-label={`Keep the review by ${user.name}`} onClick={keep}>
            Keep
          </Button>
        )}
        <Button variant="secondary" aria-label={`${review.reply ? 'Change reply' : 'Reply'} to the review by ${user.name}`} onClick={onReply}>
          {review.reply ? 'Change reply' : 'Reply'}
        </Button>
        <Button aria-label={`Remove the review by ${user.name}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}

const lists = [
  ['', 'Reported by customers'],
  ['unanswered', 'Without a reply'],
  ['all', 'All reviews'],
];
const ratings = [['', 'Any number'], ...[5, 4, 3, 2, 1].map((number) => [String(number), `${number} ${number === 1 ? 'star' : 'stars'}`])];
const nothing = { '': 'There are no reported reviews.', unanswered: 'Every review with a text has a reply.', all: 'Nobody has written a review yet.' };

export default function Reviews() {
  const { values, page, query, change, goTo } = useListParams(['show', 'q', 'rating', 'sort']);
  const reviews = useApi(`/admin/reviews?${query}`);
  const notify = useToast();
  const [removing, setRemoving] = useState(null);
  const [replying, setReplying] = useState(null);

  const empty = values.rating ? 'No review in this list has this number of stars.' : nothing[values.show];

  // `gone` says that the review is no longer in this list.
  function finish(message, gone) {
    setReplying(null);
    notify(message);
    // The last one on a page leaves that page empty.
    if (gone && reviews.data.items.length === 1 && page > 1) goTo(page - 1);
    else reviews.reload();
  }

  return (
    <AdminPage title="Reviews" actions={<DownloadButton path="/admin/reviews/export" name="reviews" filters={values} />}>
      <p className="mb-6 max-w-prose text-haze">Everyone can read a reply. Keep a reported review to clear its reports, or remove it for everyone.</p>
      <div className="flex flex-wrap items-start gap-x-4">
        <SearchForm label="Film, customer or text" value={values.q} onSearch={(q) => change({ q })} />
        <Select label="Show" value={values.show} onChange={(event) => change({ show: event.target.value })} options={lists} className="mb-6" />
        <Select label="Stars" value={values.rating} onChange={(event) => change({ rating: event.target.value })} options={ratings} className="mb-6" />
        <Select
          label="Sort by"
          value={values.sort}
          onChange={(event) => change({ sort: event.target.value })}
          options={[
            ['', values.show ? 'Newest first' : 'Most reported first'],
            ['oldest', 'Oldest first'],
            ['lowest', 'Fewest stars first'],
          ]}
          className="mb-6"
        />
      </div>
      <Loaded request={reviews}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q ? 'No review in this list matches the search.' : empty}</p>
          ) : (
            <>
              <ul className="space-y-4">
                {items.map((review) => (
                  <StaffReview key={review.id} review={review} onKept={() => finish('The review stays, and its reports are cleared.', !values.show)} onReply={() => setReplying({ ...review, author: review.user.name })} onRemove={() => setRemoving(review)} />
                ))}
              </ul>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <ReplyReview review={replying} onClose={() => setReplying(null)} onSaved={({ reply }) => finish(reply ? 'The reply was saved.' : 'The reply was removed.', values.show === 'unanswered')} />
      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this review?"
        message={`The review by ${removing?.user.name} will be deleted for everyone.`}
        confirmLabel="Remove review"
        send={() => api.delete(`/admin/reviews/${removing.id}`)}
        onClose={() => setRemoving(null)}
        onDone={() => finish('The review was removed.', true)}
      />
    </AdminPage>
  );
}
