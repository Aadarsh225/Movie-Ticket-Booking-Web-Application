import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Button from '../../components/ui/Button.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, describeError, fieldError } from '../../lib/api.js';
import { hasWords } from '../../lib/hasWords.js';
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
      {!item.id && item.answer && <p className="text-marquee">A customer wrote this. Take out names, booking references and anything else about them, because everyone can read it.</p>}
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

// Shows the answer of the server after a move, instead of loading the page again, so the button keeps the focus.
function QuestionList({ loaded, onEdit, onDelete }) {
  const [items, setItems] = useState(loaded);
  const [text, setText] = useState('');
  const isSearching = Boolean(text.trim());
  const shown = items.filter(({ question, answer }) => hasWords(`${question} ${answer}`, text));
  const { busy, submit } = useSubmit();
  const notify = useToast();

  async function move(from, to) {
    // The buttons are never really disabled, because that would take the focus away.
    if (busy || !items[to]) return;
    const ids = items.map((item) => item.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    const saved = await submit(async () => {
      try {
        return await api.put('/admin/questions/order', { ids });
      } catch (failure) {
        notify(describeError(failure).message, 'error');
        throw failure;
      }
    });
    if (!saved) return;
    setItems(saved.items);
    notify(`The question is now number ${to + 1} of ${saved.items.length}.`);
  }

  return (
    <>
      {items.length > 1 && <Input label="Search these questions" type="search" maxLength={100} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="max-w-lg" />}
      <p role="status" className="my-3 min-h-6 text-haze">
        {isSearching && (shown.length > 0 ? `${shown.length} of ${items.length} questions. Clear the search to move them.` : 'No common question matches.')}
      </p>
      <ul className="space-y-4">
        {shown.map((item, index) => (
          <li key={item.id} className="rounded-xl bg-midnight p-5">
            <h2 className="text-2xl break-words">{item.question}</h2>
            <p className="mt-2 break-words whitespace-pre-line">{item.answer}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="secondary" aria-label={`Edit: ${item.question}`} onClick={() => onEdit(item)}>
                Edit
              </Button>
              {/* Among a few of them, the next place would not be clear. */}
              {!isSearching &&
                items.length > 1 &&
                [
                  ['Move up', index - 1],
                  ['Move down', index + 1],
                ].map(([label, to]) => (
                  <Button key={label} variant="secondary" aria-label={`${label}: ${item.question}`} aria-disabled={!items[to]} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-55" onClick={() => move(index, to)}>
                    {label}
                  </Button>
                ))}
              <Button variant="quiet" aria-label={`Delete: ${item.question}`} onClick={() => onDelete(item)}>
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Questions() {
  const questions = useApi('/questions');
  const notify = useToast();
  const { state } = useLocation();
  const navigate = useNavigate();
  // The question in the form; one without an id is new, and may begin with an answered message.
  const [chosen, setChosen] = useState(state);
  const [deleting, setDeleting] = useState(null);

  function close() {
    setChosen(null);
    // Otherwise the message would be back after loading the page again.
    if (state) navigate('.', { replace: true });
  }

  function finish(message) {
    close();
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
            <QuestionList loaded={items} onEdit={setChosen} onDelete={setDeleting} />
          )
        }
      </Loaded>
      <Modal open={Boolean(chosen)} title={chosen?.id ? 'Edit question' : 'Add question'} onClose={close}>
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
