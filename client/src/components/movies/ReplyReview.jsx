import { api, fieldError } from '../../lib/api.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Modal from '../ui/Modal.jsx';

function ReplyForm({ review, onSaved }) {
  const { busy, error, submit } = useSubmit();

  async function save(event) {
    event.preventDefault();
    const text = new FormData(event.currentTarget).get('text');
    const saved = await submit(() => api.put(`/admin/reviews/${review.id}/reply`, { text }));
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {review.text && <p className="max-h-48 overflow-y-auto break-words whitespace-pre-line text-haze">{review.text}</p>}
      <Input label="Reply" name="text" multiline rows={5} required={!review.reply} maxLength={1000} defaultValue={review.reply ?? ''} hint={review.reply ? 'Everyone can read it. Empty the field to remove the reply.' : 'Everyone can read it.'} error={fieldError(error, 'text') ?? error?.message} />
      <Button type="submit" loading={busy}>
        Save reply
      </Button>
    </form>
  );
}

// `review` is the one being answered, or null.
export default function ReplyReview({ review, onClose, onSaved }) {
  return (
    <Modal open={Boolean(review)} title={`Reply to the review by ${review?.author}`} onClose={onClose}>
      {review && <ReplyForm review={review} onSaved={onSaved} />}
    </Modal>
  );
}
