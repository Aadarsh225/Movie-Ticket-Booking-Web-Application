// The marks used on food in India: a green dot, or a red triangle. Nothing when it is not known.
export default function Diet({ vegetarian }) {
  if (vegetarian == null) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-normal text-haze">
      <svg viewBox="0 0 16 16" aria-hidden="true" className={`size-4 ${vegetarian ? 'text-exit' : 'text-blush'}`}>
        <rect x="1" y="1" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" />
        {vegetarian ? <circle cx="8" cy="8" r="3.5" fill="currentColor" /> : <path d="M8 4l4 7.5H4z" fill="currentColor" />}
      </svg>
      {vegetarian ? 'Vegetarian' : 'Not vegetarian'}
    </span>
  );
}
