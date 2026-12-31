import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { indianDate } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';

export default function NoticeForm({ text, lastDay }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    const saved = await submit(() => api.put('/admin/notice', { text: data.get('text'), lastDay: data.get('lastDay') || null }));
    if (saved) notify(saved.text ? 'Visitors see the announcement within a minute.' : 'The announcement disappears within a minute.');
  }

  return (
    <form onSubmit={save} className="max-w-2xl space-y-4">
      <Input label="Message" name="text" multiline rows={2} maxLength={200} defaultValue={text} hint="Shown at the top of every page until a visitor hides it. Leave it empty to show nothing." error={fieldError(error, 'text')} />
      <Input label="Last day" name="lastDay" type="date" min={indianDate(new Date())} defaultValue={lastDay ?? ''} hint="Leave it empty to show the message until you remove it." error={fieldError(error, 'lastDay')} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save announcement
      </Button>
    </form>
  );
}
