import { categories } from '../seats/categories.js';
import Table from './Table.jsx';
import { countSeats } from './layout.js';

// A read-only summary of a layout that can no longer change.
export default function SeatPlan({ layout }) {
  return (
    <>
      <p className="mb-4">{countSeats(layout)} seats</p>
      <Table label="Seat layout" columns={['Row', 'Type', 'Seats', 'Seat numbers']}>
        {layout.rows.map(({ row, category, numbers }) => (
          <tr key={row}>
            <td>{row}</td>
            <td>{categories[category].label}</td>
            <td>{numbers.length}</td>
            <td>{numbers.join(', ')}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
