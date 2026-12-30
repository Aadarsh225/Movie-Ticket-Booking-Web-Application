import { useId, useState } from 'react';

const NEAR = 100;

// Only near the limit. The spoken text changes in steps, so that it does not interrupt every key.
function CharactersLeft({ left }) {
  const number = Math.abs(left);
  const text = `${number} ${number === 1 ? 'character' : 'characters'} ${left < 0 ? 'too many' : 'left'}`;
  const spoken = left < 0 ? 'The text is too long' : left === 0 ? 'No characters left' : `Fewer than ${left < 20 ? 20 : NEAR} characters left`;
  return (
    <>
      {left < NEAR && (
        <p aria-hidden="true" className={`mt-1.5 text-sm ${left < 0 ? 'text-blush' : 'text-marquee'}`}>
          {text}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {left < NEAR && spoken}
      </p>
    </>
  );
}

// `multiline` makes it a text area, which says how many characters are left when `maxLength` is near.
export default function Input({ label, error, hint, multiline = false, className = '', ...props }) {
  const Field = multiline ? 'textarea' : 'input';
  const id = useId();
  const [typed, setTyped] = useState(props.defaultValue?.length ?? 0);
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
        onInput={(event) => setTyped(event.target.value.length)}
        {...props}
      />
      {multiline && props.maxLength && <CharactersLeft left={props.maxLength - (props.value?.length ?? typed)} />}
      {note && (
        <p id={noteId} className={`mt-1.5 text-sm ${error ? 'text-blush' : 'text-haze'}`}>
          {note}
        </p>
      )}
    </div>
  );
}
