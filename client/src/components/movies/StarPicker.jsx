// Radio buttons underneath, so the keyboard and screen readers work as usual.
export default function StarPicker({ legend, value, onChange }) {
  return (
    <fieldset>
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="flex">
        {[1, 2, 3, 4, 5].map((star) => (
          <label key={star} className={`flex size-11 cursor-pointer items-center justify-center rounded-md text-3xl has-focus-visible:outline-3 has-focus-visible:outline-marquee ${star <= value ? 'text-marquee' : 'text-seam hover:text-haze'}`}>
            <input type="radio" name="rating" value={star} required checked={star === value} onChange={() => onChange(star)} className="sr-only" />
            <span aria-hidden="true">★</span>
            <span className="sr-only">
              {star} {star === 1 ? 'star' : 'stars'}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
