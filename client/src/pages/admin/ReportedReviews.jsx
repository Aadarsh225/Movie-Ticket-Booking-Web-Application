import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Stars from '../../components/movies/Stars.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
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

function ReportedReview({ review, onKept, onRemove }) {
  const { busy, error, submit } = useSubmit();
  const { movie, user, reasons } = review;

  async function keep() {
    if (await submit(() => api.post(`/admin/reviews/${review.id}/keep`))) onKept();
  }

  return (
    <li className="rounded-xl bg-midnight p-5">
      <p className="text-marquee">
        {reasons.length} {reasons.length === 1 ? 'report' : 'reports'}: {describeReasons(reasons)}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-3">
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
      {error && (
        <p role="alert" className="mt-3 text-blush">
          {error.message}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <Button variant="secondary" loading={busy} aria-label={`Keep the review by ${user.name}`} onClick={keep}>
          Keep
        </Button>
        <Button aria-label={`Remove the review by ${user.name}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}

export default function ReportedReviews() {
  const { page, query, goTo } = useListParams([]);
  const reported = useApi(`/admin/reviews?${query}`);
  const notify = useToast();
  const [removing, setRemoving] = useState(null);

  function finish(message) {
    notify(message);
    // The last one on a page leaves that page empty.
    if (reported.data.items.length === 1 && page > 1) goTo(page - 1);
    else reported.reload();
  }

  return (
    <AdminPage title="Reported reviews">
      <p className="mb-6 max-w-prose text-haze">Customers reported these. Keep a review to clear its reports, or remove it for everyone.</p>
      <Loaded request={reported}>
        {({ items, pages }) =>
          items.length === 0 ? (
            <p className="text-haze">There are no reported reviews.</p>
          ) : (
            <>
              <ul className="space-y-4">
                {items.map((review) => (
                  <ReportedReview key={review.id} review={review} onKept={() => finish('The review stays, and its reports are cleared.')} onRemove={() => setRemoving(review)} />
                ))}
              </ul>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this review?"
        message={`The review by ${removing?.user.name} will be deleted for everyone.`}
        confirmLabel="Remove review"
        send={() => api.delete(`/admin/reviews/${removing.id}`)}
        onClose={() => setRemoving(null)}
        onDone={() => finish('The review was removed.')}
      />
    </AdminPage>
  );
}
