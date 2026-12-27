import { useId } from 'react';

// Options are [value, label] pairs.
export default function Select({ label, options, className = '', ...props }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <select id={id} className="min-h-11 w-full rounded-md border border-seam bg-midnight px-3 py-2" {...props}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
