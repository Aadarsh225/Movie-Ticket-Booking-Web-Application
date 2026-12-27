import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import { formatShowTime, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

export default function Overview() {
  const shows = useApi(`/admin/shows?date=${indianDate(new Date())}&limit=100`);
  return (
    <AdminPage title="Overview">
      <h2 className="mb-4 text-3xl">Showing today</h2>
      <Loaded request={shows}>
        {({ items }) =>
          items.length === 0 ? (
            <p className="text-haze">There are no showtimes today.</p>
          ) : (
            <Table label="Showing today" columns={['Time', 'Movie', 'Cinema', 'Seats sold']}>
              {items.map((show) => (
                <tr key={show.id}>
                  <td className="whitespace-nowrap">{formatShowTime(show.startsAt)}</td>
                  <td>{show.movie.title}</td>
                  <td>
                    {show.cinema.name}, {show.screen.name}
                  </td>
                  <td>
                    {show.soldSeats} of {show.seatCount}
                  </td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
    </AdminPage>
  );
}
