import { useId } from 'react';

// `multiline` makes it a text area.
export default function Input({ label, error, hint, multiline = false, className = '', ...props }) {
  const Field = multiline ? 'textarea' : 'input';
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <Field
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={note ? noteId : undefined}
        className={`min-h-11 w-full rounded-md border bg-midnight px-3 py-2 placeholder:text-haze ${error ? 'border-blush' : 'border-seam'}`}
        {...props}
      />
      {note && (
        <p id={noteId} className={`mt-1.5 text-sm ${error ? 'text-blush' : 'text-haze'}`}>
          {note}
        </p>
      )}
    </div>
  );
}
