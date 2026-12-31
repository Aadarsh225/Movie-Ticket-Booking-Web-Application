import { useState } from 'react';
import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import DownloadButton from '../../components/admin/DownloadButton.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Button from '../../components/ui/Button.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import Input from '../../components/ui/Input.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import SearchForm from '../../components/ui/SearchForm.jsx';
import Select from '../../components/ui/Select.jsx';
import { useToast } from '../../context/toast-context.js';
import { api, fieldError } from '../../lib/api.js';
import { formatDuration, formatShowDay, formatShowTime, timeSince } from '../../lib/format.js';
import { topics } from '../../lib/topics.js';
import { useApi } from '../../lib/useApi.js';
import { useListParams } from '../../lib/useListParams.js';
import { useSubmit } from '../../lib/useSubmit.js';

function AnswerForm({ message, onSaved }) {
  const { busy, error, submit } = useSubmit();
  const [text, setText] = useState(message.answer ?? '');
  // An extra: without common questions staff simply write.
  const common = useApi('/questions').data?.items ?? [];

  // Added below what is already written, so nothing is lost.
  function insert(id) {
    const { answer } = common.find((item) => item.id === id);
    setText((written) => (written.trim() ? `${written.trimEnd()}\n\n${answer}` : answer));
  }

  async function save(event) {
    event.preventDefault();
    if (await submit(() => (message.answer ? api.patch : api.put)(`/admin/messages/${message.id}/answer`, { text }))) onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className="max-h-48 overflow-y-auto break-words whitespace-pre-line text-haze">{message.text}</p>
      {common.length > 0 && <Select label="Insert the answer to a common question" value="" onChange={(event) => insert(event.target.value)} options={[['', 'Choose a question'], ...common.map(({ id, question }) => [id, question])]} />}
      <Input label="Answer" name="text" multiline rows={6} value={text} onChange={(event) => setText(event.target.value)} required maxLength={2000} hint={message.answer ? 'The customer sees the new text on the site. No new email is sent.' : 'The customer gets it by email.'} error={fieldError(error, 'text') ?? error?.message} />
      <Button type="submit" loading={busy}>
        {message.answer ? 'Save correction' : 'Send answer'}
      </Button>
    </form>
  );
}

export default function Messages() {
  const { values, page, query, change, goTo } = useListParams(['topic', 'q', 'state']);
  const messages = useApi(`/admin/messages?${query}`);
  const notify = useToast();
  const [chosen, setChosen] = useState(null);
  const open = messages.data?.waitingByTopic ?? {};
  const topicChoices = Object.entries(topics).map(([id, name]) => [id, open[id] ? `${name} (${open[id]} waiting)` : name]);

  function finish() {
    setChosen(null);
    notify(chosen.answer ? 'The answer was corrected.' : 'The answer was sent.');
    // The last one that was waiting on a page leaves that page empty.
    if (values.state && messages.data.items.length === 1 && page > 1) goTo(page - 1);
    else messages.reload();
  }

  return (
    <AdminPage title="Messages" actions={<DownloadButton path="/admin/messages/export" name="messages" filters={values} />}>
      <SearchForm label="Message, answer, name or email" value={values.q} onSearch={(q) => change({ q })} />
      <Select label="About" options={[['', 'Anything'], ...topicChoices]} value={values.topic} onChange={(event) => change({ topic: event.target.value })} className="mb-3 max-w-xs" />
      <div className="mb-4">
        <Checkbox label="Only messages waiting for an answer" checked={values.state === 'waiting'} onChange={(event) => change({ state: event.target.checked ? 'waiting' : '' })} />
      </div>
      <Loaded request={messages}>
        {({ items, pages, waiting, answerSeconds }) =>
          items.length === 0 ? (
            <p className="text-haze">{values.q ? 'No message matches this search.' : values.state ? 'No such message is waiting for an answer.' : values.topic ? 'No message is about this.' : 'No customer has written yet.'}</p>
          ) : (
            <>
              <div className="mb-4">
                <p>{waiting === 0 ? 'Every message is answered.' : `${waiting} waiting for an answer`}</p>
                {answerSeconds != null && <p className="text-haze">In the last 30 days customers waited {formatDuration(answerSeconds * 1000)} for an answer on average.</p>}
              </div>
              <ul className="space-y-4">
                {items.map((message) => (
                  <li key={message.id} className="rounded-xl bg-midnight p-5">
                    <p className="text-sm break-words text-haze">
                      <Link to={`/admin/users/${message.user.id}`} className="text-base font-semibold text-marquee underline underline-offset-4">
                        {message.user.name}
                      </Link>
                      , {message.user.email}, {formatShowDay(message.createdAt)}, {formatShowTime(message.createdAt)}
                    </p>
                    <p className="mt-2 font-semibold">{topics[message.topic]}</p>
                    <p className="mt-1 break-words whitespace-pre-line">{message.text}</p>
                    {message.answer ? (
                      <>
                        <p className="mt-4 border-l-4 border-marquee pl-4 break-words whitespace-pre-line">{message.answer}</p>
                        <Button variant="quiet" className="mt-2" aria-label={`Correct answer to ${message.user.name}: ${message.text.slice(0, 60)}`} onClick={() => setChosen(message)}>
                          Correct answer
                        </Button>
                        <Button variant="quiet" className="mt-2" to="/admin/questions" state={{ question: message.text.replace(/\s+/g, ' ').slice(0, 200), answer: message.answer }} aria-label={`Make a common question of: ${message.text.slice(0, 60)}`}>
                          Make a common question
                        </Button>
                      </>
                    ) : (
                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <Button aria-label={`Answer ${message.user.name}`} onClick={() => setChosen(message)}>
                          Answer
                        </Button>
                        <span className="text-marquee">Waiting for {timeSince(message.createdAt)}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <Pagination page={page} pages={pages} onChange={goTo} />
            </>
          )
        }
      </Loaded>
      <Modal open={Boolean(chosen)} title={chosen?.answer ? `Correct the answer to ${chosen.user.name}` : `Answer ${chosen?.user.name}`} onClose={() => setChosen(null)}>
        {chosen && <AnswerForm message={chosen} onSaved={finish} />}
      </Modal>
    </AdminPage>
  );
}
