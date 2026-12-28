// The free seats next to each other that are closest to the middle of the row and two thirds back, or null.
// Wheelchair spaces are left for people who need them.
// Numbers that follow each other are neighbours; a missing number is an aisle.
export function bestSeats(seats, category, count) {
  const rows = [...new Set(seats.map((seat) => seat.row))];
  const numbers = seats.map((seat) => seat.number);
  const middle = (Math.min(...numbers) + Math.max(...numbers)) / 2;
  const idealRow = (rows.length - 1) * (2 / 3);

  let best = null;
  for (const [index, row] of rows.entries()) {
    const free = seats.filter((seat) => seat.row === row && seat.available && !seat.wheelchair && seat.category === category).toSorted((a, b) => a.number - b.number);
    for (let start = 0; start + count <= free.length; start += 1) {
      const block = free.slice(start, start + count);
      const [first, last] = [block[0].number, block.at(-1).number];
      if (last - first !== count - 1) continue;
      const distance = Math.hypot((first + last) / 2 - middle, index - idealRow);
      if (!best || distance < best.distance) best = { block, distance };
    }
  }
  return best && best.block;
}
