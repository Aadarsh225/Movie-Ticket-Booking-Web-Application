import { useSubmit } from '../../lib/useSubmit.js';
import Button from './Button.jsx';
import Modal from './Modal.jsx';

function Question({ message, confirmLabel, send, onClose, onDone }) {
  const { busy, error, submit } = useSubmit();

  async function confirm() {
    const answer = await submit(send);
    if (!answer) return;
    onClose();
    onDone(answer);
  }

  return (
    <>
      <p>{message}</p>
      {error && (
        <p role="alert" className="mt-4 text-blush">
          {error.message}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="quiet" onClick={onClose}>
          Go back
        </Button>
        <Button loading={busy} onClick={confirm}>
          {confirmLabel}
        </Button>
      </div>
    </>
  );
}

// Asks before sending a change. A failure stays in the dialog, where it can be read and retried.
export default function ConfirmDialog({ open, title, onClose, ...question }) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <Question onClose={onClose} {...question} />
    </Modal>
  );
}
