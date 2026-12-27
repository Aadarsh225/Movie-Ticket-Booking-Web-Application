import { useLocation } from 'react-router';
import { useToast } from '../../context/toast-context.js';
import { useUser } from '../../context/user-context.js';
import { api, describeError } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

// Labels and messages are [when off, when on].
function Switch({ path, labels, messages }) {
  const { data, reload } = useApi(path);
  const { busy, submit } = useSubmit();
  const notify = useToast();
  if (!data) return null;

  async function change() {
    const done = await submit(async () => {
      try {
        return await (data.saved ? api.delete(path) : api.put(path));
      } catch (failure) {
        notify(describeError(failure).message, 'error');
        throw failure;
      }
    });
    if (!done) return;
    notify(messages[Number(done.saved)]);
    reload();
  }

  return (
    <Button variant="secondary" loading={busy} onClick={change}>
      {labels[Number(data.saved)]}
    </Button>
  );
}

// Something a customer turns on and off at one address, or a link to sign in first and come back.
export default function SwitchButton({ signIn, ...props }) {
  const { status } = useUser();
  const { pathname } = useLocation();
  if (status === 'ready') return <Switch {...props} />;
  if (status !== 'signed-out') return null;
  return (
    <Button variant="secondary" to={`/sign-in?${new URLSearchParams({ redirect_url: `${window.location.origin}${pathname}` })}`}>
      {signIn}
    </Button>
  );
}
