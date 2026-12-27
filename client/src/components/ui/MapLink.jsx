// Opens the place in Google Maps, which finds it by name and address and starts the directions there.
export default function MapLink({ place, className = '' }) {
  return (
    <a href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: place })}`} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4 print:hidden ${className}`}>
      Find it on the map (opens in a new tab)
    </a>
  );
}
