import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { reportReasons } from '../../lib/report-reasons.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Modal from '../ui/Modal.jsx';
import Select from '../ui/Select.jsx';

function ReportForm({ review, onClose }) {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function send(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get('reason');
    if (!(await submit(() => api.post(`/reviews/${review.id}/report`, { reason })))) return;
    onClose();
    notify('Thank you. Our staff will look at this review.');
  }

  return (
    <form onSubmit={send} className="space-y-4">
      <Select label="What is wrong with it?" name="reason" required defaultValue="" options={[['', 'Choose a reason'], ...Object.entries(reportReasons)]} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Send report
      </Button>
    </form>
  );
}

// `review` is the one being reported, or null.
export default function ReportReview({ review, onClose }) {
  return (
    <Modal open={Boolean(review)} title={`Report the review by ${review?.author}`} onClose={onClose}>
      {review && <ReportForm review={review} onClose={onClose} />}
    </Modal>
  );
}
