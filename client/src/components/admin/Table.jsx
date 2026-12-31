// Wide tables scroll inside their own area on small screens; tabIndex lets the keyboard scroll it. Text for screen readers is positioned, so without `relative` it would widen the page.
export default function Table({ label, columns, children }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto rounded-xl bg-midnight">
      <table className="w-full min-w-2xl text-left print:min-w-0 [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3">
        <thead className="border-b border-seam text-haze">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="font-medium whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-velvet">{children}</tbody>
      </table>
    </div>
  );
}
