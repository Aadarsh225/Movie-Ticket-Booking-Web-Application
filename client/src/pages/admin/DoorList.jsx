import { useParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import { seatName } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import { formatShowDay, formatShowTime } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

export default function DoorList() {
  const { id } = useParams();
  const list = useApi(`/admin/shows/${encodeURIComponent(id)}/door`);
  return (
    <AdminPage
      title="Door list"
      actions={
        <Button className="print:hidden" onClick={() => window.print()}>
          Print list
        </Button>
      }
    >
      <Loaded request={list}>
        {({ show, items }) => (
          <>
            <p className="mb-6">
              <strong>{show.movie.title}</strong>, {formatShowDay(show.startsAt)}, {formatShowTime(show.startsAt)}, {show.cinema.name}, {show.screen.name}
            </p>
            {items.length === 0 ? (
              <p className="text-haze">No seats are sold yet.</p>
            ) : (
              <Table label="Door list" columns={['Seat', 'Customer', 'Reference', 'Checked in']}>
                {items.map((seat) => (
                  <tr key={seat.id}>
                    <td className="font-semibold">{seatName(seat)}</td>
                    <td className="break-words">{seat.customer}</td>
                    <td className="tracking-wider">{seat.reference}</td>
                    <td>{seat.checkedInAt ? formatShowTime(seat.checkedInAt) : 'Not yet'}</td>
                  </tr>
                ))}
              </Table>
            )}
          </>
        )}
      </Loaded>
    </AdminPage>
  );
}
