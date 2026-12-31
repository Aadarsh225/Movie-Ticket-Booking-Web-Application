import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';

const choices = { wantsReminders: 'A reminder 3 hours before my show', wantsOpenings: 'News that a film on my watchlist can be booked', wantsReviewRequests: 'A request to rate a film the day after I saw it' };

function ChoicesForm({ saved }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(Object.keys(choices).map((name) => [name, data.has(name)]));
    if (await submit(() => api.patch('/me', values))) notify('Your email choices were saved.');
  }

  return (
    <form onSubmit={save} className="mt-3">
      {Object.entries(choices).map(([name, label]) => (
        <Checkbox key={name} label={label} name={name} defaultChecked={saved[name]} />
      ))}
      {error && (
        <p role="alert" className="mt-2 text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" variant="secondary" loading={busy} className="mt-3">
        Save email choices
      </Button>
    </form>
  );
}

export default function EmailChoices() {
  // Asked again here, because the copy of the page header is from when the site was opened.
  const { data, error, reload } = useApi('/me');
  return (
    <section aria-labelledby="emails" className="mt-8 rounded-xl bg-midnight p-5 sm:p-7">
      <h2 id="emails" className="text-3xl">
        Emails
      </h2>
      <p className="mt-1 max-w-prose text-haze">Tickets, cancellations and answers to your messages are always sent. So are emails you ask for on the page of a showtime.</p>
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && <ChoicesForm saved={data} />}
      {!error && !data && (
        <div role="status" className="mt-3">
          <span className="sr-only">Loading your email choices</span>
          <Skeleton className="h-48" />
        </div>
      )}
    </section>
  );
}
