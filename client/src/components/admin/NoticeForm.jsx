import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';

export default function NoticeForm({ text }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function save(event) {
    event.preventDefault();
    const saved = await submit(() => api.put('/admin/notice', { text: new FormData(event.target).get('text') }));
    if (saved) notify(saved.text ? 'Visitors see the announcement within a minute.' : 'The announcement disappears within a minute.');
  }

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      <Input label="Message" name="text" multiline rows={2} maxLength={200} defaultValue={text} hint="Shown at the top of every page. Leave it empty to show nothing." error={fieldError(error, 'text') ?? error?.message} />
      <Button type="submit" loading={busy}>
        Save announcement
      </Button>
    </form>
  );
}
