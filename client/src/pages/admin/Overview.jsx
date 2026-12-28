import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import NoticeForm from '../../components/admin/NoticeForm.jsx';
import Table from '../../components/admin/Table.jsx';
import { formatPrice, formatShowTime, indianDate } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

const countFormat = new Intl.NumberFormat('en-IN');

const tiles = (stats) => [
  ['Revenue today', formatPrice(stats.today.revenue)],
  ['Tickets sold today', countFormat.format(stats.today.tickets)],
  ['Total revenue', formatPrice(stats.total.revenue)],
  ['Total tickets sold', countFormat.format(stats.total.tickets)],
  ['Paid bookings', countFormat.format(stats.total.bookings)],
  ['Customers', countFormat.format(stats.customers)],
  ['Active movies', countFormat.format(stats.activeMovies)],
  ['Upcoming showtimes', countFormat.format(stats.upcomingShows)],
];

const percent = new Intl.NumberFormat('en-IN', { style: 'percent' });

function describeChange(now, before) {
  if (!before) return now ? 'Nothing in the 7 days before' : 'Also nothing in the 7 days before';
  if (now === before) return 'The same as in the 7 days before';
  return `${percent.format(Math.abs(now - before) / before)} ${now > before ? 'more' : 'less'} than in the 7 days before`;
}

const weekTiles = [
  ['Revenue', 'revenue', formatPrice],
  ['Tickets sold', 'tickets', countFormat.format],
  ['Paid bookings', 'bookings', countFormat.format],
];

export default function Overview() {
  const stats = useApi('/admin/reports/stats');
  const shows = useApi(`/admin/shows?date=${indianDate(new Date())}&limit=100`);
  const notice = useApi('/notice');
  const waiting = useApi('/admin/messages').data?.waiting;
  const reported = useApi('/admin/reviews').data?.total;
  return (
    <AdminPage title="Overview">
      {waiting > 0 && (
        <p className="mb-6">
          <Link to="/admin/messages" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
            {waiting === 1 ? '1 customer message is waiting for an answer' : `${waiting} customer messages are waiting for an answer`}
          </Link>
        </p>
      )}
      {reported > 0 && (
        <p className="mb-6">
          <Link to="/admin/reviews" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
            {reported === 1 ? '1 review was reported by customers' : `${reported} reviews were reported by customers`}
          </Link>
        </p>
      )}
      <Loaded request={stats}>
        {(data) => (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-xl bg-midnight p-6 xl:grid-cols-4">
              {tiles(data).map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-haze">{label}</dt>
                  <dd className="font-display text-4xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            <h2 className="mt-10 mb-4 text-3xl">Last 7 days</h2>
            <dl className="grid gap-6 rounded-xl bg-midnight p-6 sm:grid-cols-3">
              {weekTiles.map(([label, field, format]) => (
                <div key={field}>
                  <dt className="text-haze">{label}</dt>
                  <dd className="font-display text-4xl font-bold">{format(data.week[field])}</dd>
                  <dd className="mt-1 text-sm">{describeChange(data.week[field], data.weekBefore[field])}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-haze">Revenue leaves out refunds and unpaid bookings.</p>
          </>
        )}
      </Loaded>
      <h2 className="mt-10 mb-4 text-3xl">Showing today</h2>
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
      <h2 className="mt-10 mb-4 text-3xl">Announcement</h2>
      <Loaded request={notice}>{({ text, lastDay }) => <NoticeForm text={text} lastDay={lastDay} />}</Loaded>
    </AdminPage>
  );
}
