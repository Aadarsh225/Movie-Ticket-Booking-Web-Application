import { useState } from 'react';
import { useSearchParams } from 'react-router';
import Button from '../components/ui/Button.jsx';
import Input from '../components/ui/Input.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateMessage.jsx';
import { useToast } from '../context/toast-context.js';
import { api, fieldError } from '../lib/api.js';
import { formatReleaseDate, indianDate } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useSubmit } from '../lib/useSubmit.js';

function MessageForm({ start, onSent }) {
  const { busy, error, submit } = useSubmit();

  async function send(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const sent = await submit(() => api.post('/messages', { text: new FormData(form).get('text') }));
    if (!sent) return;
    form.elements.text.value = '';
    onSent();
  }

  return (
    <form onSubmit={send} className="mt-8 space-y-4">
      <Input label="Your message" name="text" multiline rows={5} required maxLength={2000} defaultValue={start} hint="Say which cinema, film or booking it is about." error={fieldError(error, 'text') ?? error?.message} />
      <Button type="submit" loading={busy}>
        Send message
      </Button>
    </form>
  );
}

export default function Help() {
  const [params] = useSearchParams();
  const booking = params.get('booking');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(`/messages?page=${page}`);
  const notify = useToast();

  function finish() {
    notify('Your message was sent.');
    setPage(1);
    reload();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 sm:px-6">
      <title>Help | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Help</h1>
      <p className="mt-3 text-haze">Ask us anything about your booking or your visit. We answer here and by email.</p>
      <MessageForm start={booking ? `Booking ${booking}: ` : ''} onSent={finish} />
      <h2 className="mt-14 mb-4 text-3xl">Your messages</h2>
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
                </div>
              ) : (
                <p className="mt-3 text-marquee">Waiting for an answer</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={page} pages={data.pages} onChange={setPage} />}
    </div>
  );
}
