import { Link } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import NoticeForm from '../../components/admin/NoticeForm.jsx';
import Table from '../../components/admin/Table.jsx';
import ShareButton from '../../components/movies/ShareButton.jsx';
import { describeChange } from '../../lib/compare.js';
import { formatPrice, formatShowDay, formatShowTime, indianDate } from '../../lib/format.js';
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

// The same numbers as the tiles, for colleagues.
function describeToday({ today, week }) {
  const line = ({ revenue, tickets, bookings }) => `${formatPrice(revenue)}, ${countFormat.format(tickets)} ${tickets === 1 ? 'ticket' : 'tickets'}, ${countFormat.format(bookings)} ${bookings === 1 ? 'booking' : 'bookings'}`;
  return `${formatShowDay(new Date())}, until ${formatShowTime(new Date())}: ${line(today)}\nLast 7 days: ${line(week)}`;
}

const weekTiles = [
  ['Revenue', 'revenue', formatPrice],
  ['Tickets sold', 'tickets', countFormat.format],
  ['Paid bookings', 'bookings', countFormat.format],
  ['New customers', 'customers', countFormat.format, '/admin/users?group=new'],
];

const WEEK = 7 * 24 * 60 * 60 * 1000;

// Customers can only book what is planned, so staff hear about it a week before the plan ends.
function PlanEnding({ lastShowAt }) {
  if (lastShowAt && new Date(lastShowAt) - new Date() > WEEK) return null;
  return (
    <p className="mb-6">
      <Link to="/admin/shows" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
        {lastShowAt ? `The last showtime is on ${formatShowDay(lastShowAt)}. Plan more` : 'There are no upcoming showtimes. Plan some'}
      </Link>
    </p>
  );
}

// Where its prices are changed and it is copied.
const changePath = ({ startsAt, cinema, movie }) => `/admin/shows?${new URLSearchParams({ date: indianDate(startsAt), cinemaId: cinema.id, movieId: movie.id })}`;

// An extra: nothing appears when there are none or when they cannot be loaded.
function ShowList({ title, hint, path }) {
  const { data } = useApi(path);
  if (!data?.items?.length) return null;
  return (
    <>
      <h2 className="mt-10 mb-2 text-3xl">{title}</h2>
      <p className="mb-4 text-haze">{hint}</p>
      <Table label={title} columns={['Time', 'Movie', 'Cinema', 'Seats sold']}>
        {data.items.map((show) => (
          <tr key={show.id}>
            <td className="whitespace-nowrap">
              {formatShowDay(show.startsAt)}, {formatShowTime(show.startsAt)}
            </td>
            <td>
              <Link to={changePath(show)} className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                {show.movie.title}
              </Link>
            </td>
            <td>
              {show.cinema.name}, {show.screen.name}
            </td>
            <td>
              {show.soldSeats} of {show.seatCount}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

export default function Overview() {
  const stats = useApi('/admin/reports/stats');
  const shows = useApi(`/admin/shows?date=${indianDate(new Date())}&limit=100`);
  const notice = useApi('/notice');
  const waiting = useApi('/admin/messages').data?.waiting;
  const reported = useApi('/admin/reviews').data?.total;
  return (
    <AdminPage title="Overview" actions={stats.data && <ShareButton label="Share today's numbers" title="Ticket sales" text={describeToday(stats.data)} />}>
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
            <PlanEnding lastShowAt={data.lastShowAt} />
            {/* Without any showtimes the line above says enough. */}
            {data.lastShowAt && data.unplannedMovies > 0 && (
              <p className="mb-6">
                <Link to="/admin/movies?state=unplanned" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                  {data.unplannedMovies === 1 ? '1 film has no showtimes' : `${data.unplannedMovies} films have no showtimes`}
                </Link>
              </p>
            )}
            {data.refundsDue > 0 && (
              <p className="mb-6">
                <Link to="/admin/bookings?refund=due" className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
                  {data.refundsDue === 1 ? '1 refund has not gone through' : `${data.refundsDue} refunds have not gone through`}
                </Link>
              </p>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-xl bg-midnight p-6 xl:grid-cols-4">
              {tiles(data).map(([label, value]) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-haze">{label}</dt>
                  <dd className="font-display text-4xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            <h2 className="mt-10 mb-4 text-3xl">Last 7 days</h2>
            <dl className="grid gap-6 rounded-xl bg-midnight p-6 sm:grid-cols-2 xl:grid-cols-4">
              {weekTiles.map(([label, field, format, path]) => (
                <div key={field}>
                  <dt className="text-haze">{label}</dt>
                  <dd className="font-display text-4xl font-bold">
                    {path ? (
                      <Link to={path} aria-label={`${label}: ${format(data.week[field])}`} className="inline-flex min-h-11 min-w-11 items-center text-marquee underline underline-offset-4">
                        {format(data.week[field])}
                      </Link>
                    ) : (
                      format(data.week[field])
                    )}
                  </dd>
                  <dd className="mt-1 text-sm">{describeChange(data.week[field], data.weekBefore[field], 'in the 7 days before')}</dd>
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
            <Table label="Showing today" columns={['Time', 'Movie', 'Cinema', 'Seats sold', 'Arrived', 'Entrance']}>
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
                  <td>
                    {show.arrivedSeats} of {show.soldSeats}
                  </td>
                  <td>
                    <Link to={`/admin/shows/${show.id}/door`} className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-marquee underline underline-offset-4">
                      Door list <span className="sr-only">for {show.movie.title}, {formatShowTime(show.startsAt)}, {show.cinema.name}, {show.screen.name}</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </Table>
          )
        }
      </Loaded>
      <ShowList title="Nearly full showtimes" hint="They begin within 7 days and have sold at least 80% of their seats, so another showtime may sell too. Open one to copy it." path="/admin/shows/busy" />
      <ShowList title="Quiet showtimes" hint="They begin within 48 hours and have sold less than a quarter of their seats. Open one to change its prices." path="/admin/shows/quiet" />
      <h2 className="mt-10 mb-4 text-3xl">Announcement</h2>
      <Loaded request={notice}>{({ text, lastDay }) => <NoticeForm text={text} lastDay={lastDay} />}</Loaded>
    </AdminPage>
  );
}
