// Buttons for dates that are often wanted, as [label, from, to].
export default function QuickDates({ choices, from, to, onChoose }) {
  return (
    <div role="group" aria-label="Quick dates" className="mt-4 flex flex-wrap gap-2">
      {choices.map(([label, start, end]) => {
        const isChosen = from === start && to === end;
        return (
          <button key={label} type="button" aria-pressed={isChosen} onClick={() => onChoose({ from: start, to: end })} className={`min-h-11 rounded-md px-4 font-semibold ${isChosen ? 'bg-marquee text-ink' : 'bg-midnight hover:bg-velvet'}`}>
            {label}
          </button>
        );
      })}
    </div>
  );
}
