import { useLocation } from 'react-router';
import { useToast } from '../../context/toast-context.js';
import { useUser } from '../../context/user-context.js';
import { api, describeError } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

function SaveButton({ movieId }) {
  const { data, reload } = useApi(`/watchlist/${movieId}`);
  const { busy, submit } = useSubmit();
  const notify = useToast();
  if (!data) return null;

  async function change() {
    const done = await submit(async () => {
      try {
        return await (data.saved ? api.delete(`/watchlist/${movieId}`) : api.put(`/watchlist/${movieId}`));
      } catch (failure) {
        notify(describeError(failure).message, 'error');
        throw failure;
      }
    });
    if (!done) return;
    notify(done.saved ? 'Added to your watchlist' : 'Removed from your watchlist');
    reload();
  }

  return (
    <Button variant="secondary" loading={busy} onClick={change}>
      {data.saved ? 'Remove from watchlist' : 'Add to watchlist'}
    </Button>
  );
}

export default function WatchlistButton({ movieId }) {
  const { status } = useUser();
  const { pathname } = useLocation();
  if (status === 'ready') return <SaveButton movieId={movieId} />;
  if (status !== 'signed-out') return null;
  return (
    <Button variant="secondary" to={`/sign-in?${new URLSearchParams({ redirect_url: `${window.location.origin}${pathname}` })}`}>
      Sign in to save
    </Button>
  );
}
