import { useState } from 'react';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';

function QuestionForm({ item, onSaved }) {
  const { busy, error, submit } = useSubmit();

  async function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (await submit(() => (item.id ? api.patch(`/admin/questions/${item.id}`, values) : api.post('/admin/questions', values)))) onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Input label="Question" name="question" required maxLength={200} autoComplete="off" defaultValue={item.question} error={fieldError(error, 'question')} />
      <Input label="Answer" name="answer" multiline rows={6} required maxLength={2000} defaultValue={item.answer} error={fieldError(error, 'answer')} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save question
      </Button>
    </form>
  );
}

export default function Questions() {
  const questions = useApi('/questions');
  const notify = useToast();
  // The question in the form; an empty one is new.
  const [chosen, setChosen] = useState(null);
  const [deleting, setDeleting] = useState(null);

  function finish(message) {
    setChosen(null);
    notify(message);
    questions.reload();
  }

  return (
    <AdminPage title="Common questions" actions={<Button onClick={() => setChosen({})}>Add question</Button>}>
      <p className="mb-6 max-w-prose text-haze">Everyone can read these on the Help page, also without signing in.</p>
      <Loaded request={questions}>
        {({ items }) =>
          items.length === 0 ? (
            <p className="text-haze">There are no common questions yet.</p>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li key={item.id} className="rounded-xl bg-midnight p-5">
                  <h2 className="text-2xl break-words">{item.question}</h2>
                  <p className="mt-2 break-words whitespace-pre-line">{item.answer}</p>
                  <div className="mt-4 flex gap-3">
                    <Button variant="secondary" aria-label={`Edit: ${item.question}`} onClick={() => setChosen(item)}>
                      Edit
                    </Button>
                    <Button variant="quiet" aria-label={`Delete: ${item.question}`} onClick={() => setDeleting(item)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <Modal open={Boolean(chosen)} title={chosen?.id ? 'Edit question' : 'Add question'} onClose={() => setChosen(null)}>
        {chosen && <QuestionForm item={chosen} onSaved={() => finish('The question was saved.')} />}
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete this question?"
        message={`“${deleting?.question}” will disappear from the Help page.`}
        confirmLabel="Delete question"
        send={() => api.delete(`/admin/questions/${deleting.id}`)}
        onClose={() => setDeleting(null)}
        onDone={() => finish('The question was deleted.')}
      />
    </AdminPage>
  );
}
