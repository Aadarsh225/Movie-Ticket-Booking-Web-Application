import { useCallback, useEffect, useRef, useState } from 'react';
import { ToastContext } from './toast-context.js';

const VISIBLE_MS = 5000;

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);
  const timers = useRef(new Set());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const dismiss = useCallback((id) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  const notify = useCallback(
    (message, type = 'success') => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, message, type }]);
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        dismiss(id);
      }, VISIBLE_MS);
      timers.current.add(timer);
    },
    [dismiss],
  );

  return (
    <ToastContext value={notify}>
      {children}
      <div role="status" className="pointer-events-none print:hidden fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2">
        {toasts.map(({ id, message, type }) => (
          <div
            key={id}
            className={`pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md border-l-4 bg-velvet py-2 pl-4 shadow-lg shadow-ink ${type === 'error' ? 'border-blush' : 'border-exit'}`}
          >
            <p className="flex-1">{message}</p>
            <button type="button" onClick={() => dismiss(id)} aria-label="Dismiss notification" className="size-11 text-xl text-haze hover:text-screen">
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
