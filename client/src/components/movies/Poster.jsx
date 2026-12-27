import { useState } from 'react';

// Falls back to the title when there is no poster or it fails to load.
export default function Poster({ movie, className = '' }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const { posterUrl, title } = movie;

  if (!posterUrl || posterUrl === failedUrl) {
    return (
      <div className={`flex aspect-2/3 items-end rounded-lg bg-velvet p-4 ${className}`}>
        <span className="line-clamp-4 font-display text-3xl leading-none font-bold text-haze">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={posterUrl}
      alt={`Poster of ${title}`}
      loading="lazy"
      onError={() => setFailedUrl(posterUrl)}
      className={`aspect-2/3 rounded-lg bg-velvet object-cover ${className}`}
    />
  );
}
