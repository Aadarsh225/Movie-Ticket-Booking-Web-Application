import { useSearchParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import QuickDates from '../../components/admin/QuickDates.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { describeChange } from '../../lib/compare.js';
import { saveFile } from '../../lib/download.js';
import { formatPrice, formatReleaseDate, indianDate } from '../../lib/format.js';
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

// Only dates and numbers, so nothing needs quotes.
function daysCsv(days) {
  const rows = days.map(({ date, bookings, tickets, revenue }) => [date, bookings, tickets, (revenue / 100).toFixed(2)]);
  return [['Day', 'Bookings', 'Tickets', 'Revenue (INR)'], ...rows].map((row) => `${row.join(',')}\r\n`).join('');
}

const DAY = 24 * 60 * 60 * 1000;

function daysBefore(from, to) {
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  return days === 1 ? 'on the day before' : `in the ${days} days before`;
}

export default function Revenue() {
  const [params, setParams] = useSearchParams();
  const today = indianDate(new Date());
  const quick = quickDates(today);
  const from = params.get('from') || quick[1][1];
  const to = params.get('to') || today;
  const report = useApi(`/admin/reports/revenue?${new URLSearchParams({ from, to })}`);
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
          {({ total, before, days, movies, cinemas }) =>
            total.bookings === 0 ? (
              <EmptyState title="No sales in these dates" message="Paid bookings will appear here. Choose other dates to see earlier sales." />
            ) : (
              <>
                <p className="font-display text-6xl font-bold">{formatPrice(total.revenue)}</p>
                <p className="mt-2 text-haze">
                  {total.tickets} {total.tickets === 1 ? 'ticket' : 'tickets'} in {total.bookings} {total.bookings === 1 ? 'booking' : 'bookings'}, without refunds
                </p>
                <p className="mt-1">{describeChange(total.revenue, before.revenue, daysBefore(from, to))}</p>
                <SalesTable title="By movie" column="Movie" rows={movies} total={total.revenue} nameOf={(row) => row.name} />
                <SalesTable title="By cinema" column="Cinema" rows={cinemas} total={total.revenue} nameOf={(row) => `${row.name}, ${row.city}`} />
                <SalesTable title="By day" column="Day" rows={days} total={total.revenue} nameOf={(row) => formatReleaseDate(row.date)} />
                <Button variant="secondary" className="mt-4" onClick={() => saveFile(`revenue-${from}-to-${to}.csv`, 'text/csv', daysCsv(days))}>
                  Download days as spreadsheet
                </Button>
              </>
            )
          }
        </Loaded>
      </div>
    </AdminPage>
  );
}
