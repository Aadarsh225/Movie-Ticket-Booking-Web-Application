import { useEffect, useEffectEvent, useState } from 'react';

// Counts from the server's remaining seconds, so a wrong clock on the device does not matter.
export default function Countdown({ seconds, onEnd }) {
  const [left, setLeft] = useState(seconds);
  const finish = useEffectEvent(() => onEnd());

  useEffect(() => {
    const end = performance.now() + seconds * 1000;
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(next);
      if (next === 0) {
        clearInterval(timer);
        finish();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds]);

  const minutes = Math.floor(left / 60);
  return (
    <span role="timer" className={`font-display text-4xl leading-none font-bold tabular-nums ${left <= 60 ? 'text-blush' : 'text-marquee'}`}>
      {minutes}:{String(left % 60).padStart(2, '0')}
    </span>
  );
}
