import { useSearchParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import QuickDates from '../../components/ui/QuickDates.jsx';
import Table from '../../components/admin/Table.jsx';
import { categories } from '../../components/seats/categories.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { describeChange } from '../../lib/compare.js';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatLanguage, formatPrice, formatReleaseDate, indianDate } from '../../lib/format.js';
import { groupBy } from '../../lib/groupBy.js';
import { partsOfDay } from '../../lib/parts-of-day.js';
import { quickDates } from '../../lib/quick-dates.js';
import { useApi } from '../../lib/useApi.js';

const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 });

// `total` is the revenue of all rows together. It can be 0 when promo codes paid for everything.
function SalesTable({ title, column, rows, total, nameOf }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-3xl">{title}</h2>
      <Table label={title} columns={[column, 'Bookings', 'Tickets', 'Revenue', 'Share']}>
        {rows.map((row) => (
          <tr key={row.id ?? row.date}>
            <td>{nameOf(row)}</td>
            <td>{row.bookings}</td>
            <td>{row.tickets}</td>
            <td>{formatPrice(row.revenue)}</td>
            <td>{percent.format(total && row.revenue / total)}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// What one part of the bookings was worth, so it does not add up to the revenue. `count` names the number in each row.
function WorthTable({ title, note, column, count, rows }) {
  const total = rows.reduce((sum, row) => sum + row.worth, 0);
  return (
    <section className="mt-10">
      <h2 className="text-3xl">{title}</h2>
      <p className="mt-1 mb-4 text-haze">{note}</p>
      <Table label={title} columns={[column, count, 'Worth', 'Share']}>
        {rows.map(({ id, name, quantity, worth }) => (
          <tr key={id}>
            <td className="wrap-anywhere">{name}</td>
            <td>{quantity}</td>
            <td>{formatPrice(worth)}</td>
            <td>{percent.format(worth / total)}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// `what` names the button and the file.
function DownloadButton({ what, column, rows, dates, nameOf }) {
  function download() {
    const sheet = rows.map((row) => [nameOf(row), row.bookings, row.tickets, (row.revenue / 100).toFixed(2)]);
    saveFile(`revenue-${what}-${dates}.csv`, 'text/csv', toCsv([[column, 'Bookings', 'Tickets', 'Revenue (INR)'], ...sheet]));
  }

  return (
    <Button variant="secondary" className="mt-4" onClick={download}>
      Download {what} as spreadsheet
    </Button>
  );
}

// Of equal days, the latest.
function BestDay({ days }) {
  if (days.length < 2) return null;
  const best = days.reduce((most, day) => (day.revenue > most.revenue ? day : most));
  return (
    <p className="mt-1">
      Best day: {formatReleaseDate(best.date)}, with {formatPrice(best.revenue)}
    </p>
  );
}

const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'long', timeZone: 'UTC' });

const addUp = (rows) => Object.fromEntries(['bookings', 'tickets', 'revenue'].map((field) => [field, rows.reduce((total, row) => total + row[field], 0)]));

// The days of each weekday added up, from Monday to Sunday.
function weekdaysOf(days) {
  return [...groupBy(days, (day) => (new Date(day.date).getUTCDay() + 6) % 7)]
    .sort(([a], [b]) => a - b)
    .map(([id, group]) => ({ id, name: weekday.format(new Date(group[0].date)), ...addUp(group) }));
}

// The cinemas of each city added up, the highest revenue first.
const citiesOf = (cinemas) => [...groupBy(cinemas, (cinema) => cinema.city)].map(([id, group]) => ({ id, ...addUp(group) })).sort((a, b) => b.revenue - a.revenue);

const leadTimeNames = ['On the day of the show', 'The day before', '2 or 3 days before', '4 to 7 days before', 'More than a week before'];

const DAY = 24 * 60 * 60 * 1000;

// Both dates are included.
const daysIn = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY + 1;

function daysBefore(from, to) {
  const days = daysIn(from, to);
  return days === 1 ? 'on the day before' : `in the ${days} days before`;
}

// `count` is the number of all chosen days. Only those with sales are in the report.
function AverageDay({ revenue, count, withSales }) {
  if (count < 2) return null;
  const without = count - withSales;
  return (
    <p className="mt-1">
      On average {formatPrice(Math.round(revenue / count))} a day{without > 0 && `, with ${without} ${without === 1 ? 'day' : 'days'} without sales`}
    </p>
  );
}

export default function Revenue() {
  const [params, setParams] = useSearchParams();
  const today = indianDate(new Date());
  const quick = quickDates(today);
  const from = params.get('from') || quick[1][1];
  const to = params.get('to') || today;
  const report = useApi(`/admin/reports/revenue?${new URLSearchParams({ from, to })}`);
  const dates = `${from}-to-${to}`;
  const change = (field) => (event) => setParams({ from, to, [field]: event.target.value }, { replace: true });

  return (
    <AdminPage title="Revenue">
      <div className="flex flex-wrap gap-4">
        <Input label="From" type="date" value={from} max={to} onChange={change('from')} />
        <Input label="To" type="date" value={to} min={from} max={today} onChange={change('to')} />
      </div>
      <QuickDates choices={quick} from={from} to={to} onChoose={(dates) => setParams(dates, { replace: true })} />
      <div className="mt-8">
        <Loaded request={report}>
          {({ total, before, snacks, snackItems, seatTypes, leadTimes, payTimes, customers, refunds, refundedAmount, days, formats, languages, movies, cinemas }) => (
            <>
              {refunds > 0 && (
                <p className="mb-4 text-haze">
                  {formatPrice(refundedAmount)} went back to customers in {refunds} {refunds === 1 ? 'refund' : 'refunds'} in these dates.
                </p>
              )}
              {total.bookings === 0 ? (
                <EmptyState title="No sales in these dates" message="Paid bookings will appear here. Choose other dates to see earlier sales." />
              ) : (
                <>
                  <p className="font-display text-6xl font-bold">{formatPrice(total.revenue)}</p>
                  <p className="mt-2 text-haze">
                    {total.tickets} {total.tickets === 1 ? 'ticket' : 'tickets'} in {total.bookings} {total.bookings === 1 ? 'booking' : 'bookings'}, without refunds
                  </p>
                  <p className="mt-1">
                    On average {formatPrice(Math.round(total.revenue / total.bookings))} for a booking and {formatPrice(Math.round(total.revenue / total.tickets))} for a ticket, with snacks
                  </p>
                  <p className="mt-1">
                    New customers: {customers.all - customers.known}, customers who had booked before these dates: {customers.known}
                  </p>
                  {snacks > 0 && <p className="mt-1">Snacks worth {formatPrice(snacks)} are part of it, before promo codes</p>}
                  <AverageDay revenue={total.revenue} count={daysIn(from, to)} withSales={days.length} />
                  <BestDay days={days} />
                  <p className="mt-1">{describeChange(total.revenue, before.revenue, daysBefore(from, to))}</p>
                  <SalesTable title="By movie" column="Movie" rows={movies} total={total.revenue} nameOf={(row) => row.name} />
                  <DownloadButton what="films" column="Movie" rows={movies} dates={dates} nameOf={(row) => row.name} />
                  <SalesTable title="By cinema" column="Cinema" rows={cinemas} total={total.revenue} nameOf={(row) => `${row.name}, ${row.city}`} />
                  <DownloadButton what="cinemas" column="Cinema" rows={cinemas} dates={dates} nameOf={(row) => `${row.name}, ${row.city}`} />
                  {cinemas.some(({ city }) => city !== cinemas[0].city) && <SalesTable title="By city" column="City" rows={citiesOf(cinemas)} total={total.revenue} nameOf={(row) => row.id} />}
                  {formats.length > 1 && <SalesTable title="By format" column="Format" rows={formats} total={total.revenue} nameOf={(row) => row.id} />}
                  {languages.length > 1 && <SalesTable title="By language" column="Language" rows={languages} total={total.revenue} nameOf={(row) => formatLanguage(row.id)} />}
                  {seatTypes.length > 1 && (
                    <WorthTable
                      title="By seat type"
                      note="The price of the seats, before promo codes and without snacks"
                      column="Seat type"
                      count="Tickets"
                      rows={seatTypes.map(({ category, tickets, worth }) => ({ id: category, name: categories[category].label, quantity: tickets, worth }))}
                    />
                  )}
                  {snackItems.length > 0 && <WorthTable title="By snack" note="The price of the snacks, before promo codes" column="Snack" count="Sold" rows={snackItems} />}
                  {leadTimes.length > 1 && <SalesTable title="How early customers book" column="Paid" rows={leadTimes} total={total.revenue} nameOf={(row) => leadTimeNames[row.id]} />}
                  {payTimes.length > 1 && <SalesTable title="When customers pay" column="Time of day" rows={payTimes} total={total.revenue} nameOf={(row) => partsOfDay[row.id]} />}
                  {days.length > 1 && <SalesTable title="By weekday" column="Weekday" rows={weekdaysOf(days)} total={total.revenue} nameOf={(row) => row.name} />}
                  <SalesTable title="By day" column="Day" rows={days} total={total.revenue} nameOf={(row) => formatReleaseDate(row.date)} />
                  <DownloadButton what="days" column="Day" rows={days} dates={dates} nameOf={(row) => row.date} />
                </>
              )}
            </>
          )}
        </Loaded>
      </div>
    </AdminPage>
  );
}
