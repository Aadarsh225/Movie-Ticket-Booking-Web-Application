import { useState } from 'react';
import { api } from '../../lib/api.js';
import { formatReleaseDate, indianDate } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Stars from './Stars.jsx';

function HelpfulButton({ review, voted, onVoted }) {
  const [helpful, setHelpful] = useState(review.helpful);
  const { busy, error, submit } = useSubmit();

  async function toggle() {
    const path = `/reviews/${review.id}/helpful`;
    const saved = await submit(() => (voted ? api.delete(path) : api.put(path)));
    if (!saved) return;
    setHelpful(saved.helpful);
    onVoted(saved.voted);
  }

  return (
    <>
      <Button variant={voted ? 'secondary' : 'quiet'} loading={busy} aria-pressed={voted} onClick={toggle}>
        Helpful{helpful > 0 && ` (${helpful})`} <span className="sr-only">for the review by {review.author}</span>
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-blush">
          {error.message}
        </p>
      )}
    </>
  );
}

// Longer than the four lines that are shown, also on a wide screen.
const isLong = (text) => text.length > 400 || text.split('\n').length > 5;

function ReviewText({ text, reply, author, foldable }) {
  const [open, setOpen] = useState(false);
  const canFold = foldable && isLong(text);
  return (
    <>
      {text && <p className={`mt-2 break-words whitespace-pre-line ${canFold && !open ? 'line-clamp-4' : ''}`}>{text}</p>}
      {canFold && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 cursor-pointer font-semibold text-marquee underline underline-offset-4">
          {open ? 'Show less' : 'Read all'} <span className="sr-only">of the review by {author}</span>
        </button>
      )}
      {reply && (
        <div className="mt-3 border-l-4 border-marquee pl-4">
          <p className="text-sm text-haze">Reply from the cinema</p>
          <p className="mt-1 break-words whitespace-pre-line">{reply}</p>
        </div>
      )}
    </>
  );
}

// `role` is that of the reader, or undefined for a visitor. `own` has their review and votes, once these are loaded.
export default function ReviewItem({ review, role, own, onVoted, onReport, onReply, onRemove }) {
  const isOwn = review.id === own?.review?.id;
  const canVote = role && own && !isOwn;
  return (
    <li className="py-5">
      <p className="flex flex-wrap items-center gap-x-3">
        <Stars rating={review.rating} />
        <span className="font-semibold">{review.author}</span>
        <span className="text-sm text-haze">{formatReleaseDate(indianDate(review.createdAt))}</span>
      </p>
      {review.spoiler && review.text ? (
        <details className="mt-1">
          <summary className="cursor-pointer py-2.5 text-marquee">
            Gives away the story <span className="sr-only">: review by {review.author}</span>
          </summary>
          <ReviewText {...review} />
        </details>
      ) : (
        <ReviewText {...review} foldable />
      )}
      {!canVote && review.helpful > 0 && (
        <p className="mt-2 text-sm text-haze">
          {review.helpful} {review.helpful === 1 ? 'person' : 'people'} found this helpful
        </p>
      )}
      {role && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {canVote && <HelpfulButton review={review} voted={own.voted.includes(review.id)} onVoted={onVoted} />}
          {role === 'user' && !isOwn && (
            <Button variant="quiet" aria-label={`Report the review by ${review.author}`} onClick={onReport}>
              Report
            </Button>
          )}
          {role === 'admin' && (
            <>
              <Button variant="quiet" aria-label={`${review.reply ? 'Change reply' : 'Reply'} to the review by ${review.author}`} onClick={onReply}>
                {review.reply ? 'Change reply' : 'Reply'}
              </Button>
              <Button variant="quiet" aria-label={`Remove the review by ${review.author}`} onClick={onRemove}>
                Remove
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
