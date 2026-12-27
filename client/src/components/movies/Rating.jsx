export default function Rating({ value }) {
  if (value === null || value === undefined) return null;
  return (
    <span className="font-semibold text-marquee">
      <span aria-hidden="true">★ {value.toFixed(1)}</span>
      <span className="sr-only">Rated {value.toFixed(1)} out of 10</span>
    </span>
  );
}
