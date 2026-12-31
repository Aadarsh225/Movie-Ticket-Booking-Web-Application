import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import ShareButton from '../components/movies/ShareButton.jsx';
import Button from '../components/ui/Button.jsx';
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx';
import Input from '../components/ui/Input.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { useUser } from '../context/user-context.js';
import { api, fieldError } from '../lib/api.js';
import { formatDuration, formatReleaseDate, indianDate } from '../lib/format.js';
import { hasWords } from '../lib/hasWords.js';
import { topics } from '../lib/topics.js';
import { useApi } from '../lib/useApi.js';
import { useDraft } from '../lib/useDraft.js';
import { useSubmit } from '../lib/useSubmit.js';

function MessageForm({ topic, start, about, focus, onSent }) {
  const { busy, error, submit } = useSubmit();
  const form = useRef(null);
  // One for each booking, so that a question about another one does not turn up here.
  const { draft, keep, forget } = useDraft(`message ${about}`);

  useEffect(() => {
    if (!focus) return;
    const { text } = form.current.elements;
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }, [focus]);

  async function send(event) {
    event.preventDefault();
    const sent = await submit(() => api.post('/messages', Object.fromEntries(new FormData(form.current))));
    if (!sent) return;
    forget();
    form.current.elements.text.value = '';
    onSent();
  }

  return (
    <form ref={form} onSubmit={send} className="mt-8 space-y-4">
      <Select label="What is it about?" name="topic" options={Object.entries(topics)} defaultValue={topic} className="max-w-xs" />
      <Input label="Your message" name="text" multiline rows={5} required maxLength={2000} defaultValue={draft ?? start} onChange={(event) => keep(event.target.value)} hint="Say which cinema, film or booking it is about." error={fieldError(error, 'text') ?? error?.message} />
      <Button type="submit" loading={busy}>
        Send message
      </Button>
    </form>
  );
}

function CommonQuestions() {
  const { data, error, loading, reload } = useApi('/questions');
  const [text, setText] = useState('');
  const { hash } = useLocation();

  // The questions arrive after the page, so the browser cannot find the one in a shared link by itself.
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [data, hash]);

  const shown = data?.items.filter(({ question, answer }) => hasWords(`${question} ${answer}`, text));
  // Without any, there is nothing to say about them.
  if (data?.items.length === 0) return null;
  return (
    <section aria-labelledby="questions" className="mt-10">
      <h2 id="questions" className="mb-4 text-3xl">
        Common questions
      </h2>
      {loading && <Skeleton className="h-32" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data?.items.length > 1 && (
        <>
          <Input label="Search these questions" type="search" maxLength={100} autoComplete="off" value={text} onChange={(event) => setText(event.target.value)} className="max-w-lg" />
          <p role="status" className="my-3 min-h-6 text-haze">
            {text.trim() && (shown.length > 0 ? `${shown.length} of ${data.items.length} questions` : 'No common question matches. Ask us below.')}
          </p>
        </>
      )}
      {shown?.length > 0 && (
        <ul className="divide-y divide-velvet rounded-xl bg-midnight px-5">
          {shown.map(({ id, question, answer }) => (
            <li key={id} id={`question-${id}`} className="scroll-mt-24">
              <details open={hash === `#question-${id}`}>
                <summary className="cursor-pointer py-4 text-lg font-semibold break-words">{question}</summary>
                <p className="break-words whitespace-pre-line">{answer}</p>
                <div className="py-5">
                  <ShareButton label="Share this answer" title={question} url={`${window.location.origin}/help#question-${id}`} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Contact() {
  const [params] = useSearchParams();
  const booking = params.get('booking');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/messages?page=${page}`);
  const notify = useToast();
  const [withdrawing, setWithdrawing] = useState(null);
  // The answered message that a new one is about.
  const [earlier, setEarlier] = useState(null);

  function finishWithdrawal() {
    notify('Your message was withdrawn.');
    // The last one on a page leaves that page empty.
    if (data.items.length === 1 && page > 1) setPage(page - 1);
    else reload();
  }

  function finish() {
    notify('Your message was sent.');
    setEarlier(null);
    setPage(1);
    reload();
  }

  return (
    <>
      {earlier ? (
        <MessageForm key={earlier.id} topic={earlier.topic} start={`About my message of ${formatReleaseDate(indianDate(earlier.createdAt))}: `} about={earlier.id} focus onSent={finish} />
      ) : (
        <MessageForm topic={booking ? 'booking' : 'other'} start={booking ? `Booking ${booking}: ` : ''} about={booking ?? 'anything'} onSent={finish} />
      )}
      <h2 className="mt-14 mb-4 text-3xl">Your messages</h2>
      {data?.answerSeconds != null && <p className="mb-4 text-haze">An answer takes {formatDuration(data.answerSeconds * 1000)} on average.</p>}
      {loading && <Skeleton className="h-32" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data?.items.length === 0 && <p className="text-haze">You have not sent any messages yet.</p>}
      {data?.items.length > 0 && (
        <ul className="space-y-4">
          {data.items.map((message) => (
            <li key={message.id} className="rounded-xl bg-midnight p-5">
              <p className="text-sm text-haze">Sent on {formatReleaseDate(indianDate(message.createdAt))}</p>
              <p className="mt-1 break-words whitespace-pre-line">{message.text}</p>
              {message.answer ? (
                <div className="mt-4 border-l-4 border-marquee pl-4">
                  <p className="text-sm text-haze">Answered on {formatReleaseDate(indianDate(message.answeredAt))}</p>
                  <p className="mt-1 break-words whitespace-pre-line">{message.answer}</p>
                  <Button variant="quiet" className="mt-2 -ml-5" onClick={() => setEarlier(message)}>
                    Ask more <span className="sr-only">about the message: {message.text.slice(0, 60)}</span>
                  </Button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-marquee">Waiting for an answer</p>
                  <Button variant="quiet" onClick={() => setWithdrawing(message)}>
                    Withdraw <span className="sr-only">the message: {message.text.slice(0, 60)}</span>
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={page} pages={data.pages} onChange={setPage} />}
      <ConfirmDialog
        open={Boolean(withdrawing)}
        title="Withdraw this message?"
        message="It will be deleted, and nobody will answer it."
        confirmLabel="Withdraw message"
        send={() => api.delete(`/messages/${withdrawing.id}`)}
        onClose={() => setWithdrawing(null)}
        onDone={finishWithdrawal}
      />
    </>
  );
}

export default function Help() {
  const { status, error, reload } = useUser();
  const { pathname, search } = useLocation();
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6">
      <title>Help | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Help</h1>
      <CommonQuestions />
      <h2 className="mt-14 text-3xl">Ask us</h2>
      <p className="mt-3 text-haze">Ask us anything about your booking or your visit. We answer here and by email.</p>
      {status === 'loading' && <Skeleton className="mt-8 h-64" />}
      {status === 'error' && <ErrorState title="Your account could not be loaded" message={error.message} onRetry={reload} />}
      {status === 'signed-out' && (
        <p className="mt-4">
          <Link to={`/sign-in?${new URLSearchParams({ redirect_url: `${window.location.origin}${pathname}${search}` })}`} className="font-semibold text-marquee underline underline-offset-4">
            Sign in to write to us
          </Link>
        </p>
      )}
      {status === 'ready' && <Contact />}
    </div>
  );
}
