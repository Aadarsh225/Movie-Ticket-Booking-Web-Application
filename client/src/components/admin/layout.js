// A layout being edited: `width` columns, and rows of { row, category, numbers }. A missing number is an aisle.
export const MAX_ROWS = 40;
export const MAX_WIDTH = 40;

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const sorted = (numbers) => numbers.toSorted((a, b) => a - b);

// A to Z, then AA, AB and so on.
export function nextRowName(name) {
  if (!name) return 'A';
  if (name === 'Z') return 'AA';
  const next = String.fromCharCode(name.charCodeAt(name.length - 1) + 1);
  if (next <= 'Z') return name.slice(0, -1) + next;
  return `${nextRowName(name[0])}A`;
}

export function addRow(layout) {
  const last = layout.rows.at(-1);
  // A new row repeats the aisles and type of the row in front of it.
  const row = { row: nextRowName(last?.row), category: last?.category ?? 'standard', numbers: last?.numbers ?? range(1, layout.width) };
  return { ...layout, rows: [...layout.rows, row] };
}

export function newLayout(rows, width) {
  let layout = { width, rows: [] };
  for (let index = 0; index < rows; index += 1) layout = addRow(layout);
  return layout;
}

// Seats arrive in order of row and number.
export function layoutOf(seats) {
  const rows = [];
  for (const { row, category, number } of seats) {
    if (rows.at(-1)?.row !== row) rows.push({ row, category, numbers: [] });
    rows.at(-1).numbers.push(number);
  }
  return { width: Math.max(1, ...seats.map((seat) => seat.number)), rows };
}

const mapRows = (layout, change) => ({ ...layout, rows: layout.rows.map(change) });

export const updateRow = (layout, name, change) => mapRows(layout, (row) => (row.row === name ? { ...row, ...change } : row));
export const removeRow = (layout, name) => ({ ...layout, rows: layout.rows.filter((row) => row.row !== name) });

export function toggleSeat(layout, name, number) {
  const { numbers } = layout.rows.find((row) => row.row === name);
  return updateRow(layout, name, { numbers: numbers.includes(number) ? numbers.filter((other) => other !== number) : sorted([...numbers, number]) });
}

// Turns a whole column into an aisle, or back into seats when it already is one.
export function toggleColumn(layout, number) {
  const isAisle = layout.rows.every((row) => !row.numbers.includes(number));
  return mapRows(layout, (row) => {
    const others = row.numbers.filter((other) => other !== number);
    return { ...row, numbers: isAisle ? sorted([...others, number]) : others };
  });
}

// New columns start with seats; removed columns lose theirs.
export function setWidth(layout, width) {
  const added = width > layout.width ? range(layout.width + 1, width) : [];
  return { ...mapRows(layout, (row) => ({ ...row, numbers: [...row.numbers.filter((number) => number <= width), ...added] })), width };
}

export const countSeats = (layout) => layout.rows.reduce((sum, row) => sum + row.numbers.length, 0);

// What must be fixed before saving, if anything.
export function layoutProblem({ rows }) {
  if (rows.length === 0) return 'Add at least one row.';
  const empty = rows.find((row) => row.numbers.length === 0);
  return empty ? `Row ${empty.row} has no seats. Add a seat or remove the row.` : null;
}
