import { useEffect, useId, useRef } from 'react';

// The native dialog supplies the focus trap, Escape key and backdrop.
export default function Modal({ open, onClose, title, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-seam bg-midnight text-screen backdrop:bg-ink/80"
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-3xl">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="-m-2 size-11 rounded-md text-2xl text-haze hover:text-screen">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
