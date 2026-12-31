import { useSearchParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import QuickDates from '../../components/admin/QuickDates.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import Select from '../../components/ui/Select.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatLanguage, indianDate } from '../../lib/format.js';
import { quickDates } from '../../lib/quick-dates.js';
import { useApi } from '../../lib/useApi.js';

const DAY = 24 * 60 * 60 * 1000;
const count = new Intl.NumberFormat('en-IN');
const share = ({ sold, seats }) => (seats ? sold / seats : 0);
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 });

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const times = { morning: 'Morning, 5 am to noon', afternoon: 'Afternoon, noon to 5 pm', evening: 'Evening, 5 pm to 9 pm', night: 'Night, 9 pm to 5 am' };

// The report comes with the fullest first.
const sorts = [
  ['', 'Fullest first'],
  ['emptiest', 'Emptiest first'],
  ['sold', 'Most seats sold first'],
];
const orders = { emptiest: (a, b) => share(a) - share(b), sold: (a, b) => b.sold - a.sold };

function SeatingTable({ title, column, rows, nameOf }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-3xl">{title}</h2>
      <Table label={title} columns={[column, 'Showtimes', 'Seats sold', 'Share sold']}>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{nameOf(row)}</td>
            <td>{count.format(row.shows)}</td>
            <td className="whitespace-nowrap">
              {count.format(row.sold)} of {count.format(row.seats)}
            </td>
            <td>
              <div className="flex items-center gap-3">
                <span className="w-14 shrink-0">{percent.format(share(row))}</span>
                {/* The same number as a bar, so that rows can be compared at a glance. */}
                <span aria-hidden="true" className="h-2 w-32 rounded-full bg-velvet">
                  <span className="block h-full rounded-full bg-marquee" style={{ width: `${share(row) * 100}%` }} />
                </span>
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// `what` names the button and the file.
function DownloadButton({ what, column, rows, dates, nameOf }) {
  function download() {
    const sheet = rows.map((row) => [nameOf(row), row.shows, row.sold, row.seats, (share(row) * 100).toFixed(1)]);
    saveFile(`seats-sold-${what}-${dates}.csv`, 'text/csv', toCsv([[column, 'Showtimes', 'Seats sold', 'Seats', 'Share sold (%)'], ...sheet]));
  }

  return (
    <Button variant="secondary" className="mt-4" onClick={download}>
      Download {what} as spreadsheet
    </Button>
  );
}

export default function Occupancy() {
  const [params, setParams] = useSearchParams();
  const today = new Date(indianDate(new Date())).getTime();
  const from = params.get('from') || indianDate(today - 7 * DAY);
  const to = params.get('to') || indianDate(today + 7 * DAY);
  const quick = [['Next 7 days', indianDate(today), indianDate(today + 6 * DAY)], ...quickDates(indianDate(today))];
  const report = useApi(`/admin/reports/occupancy?${new URLSearchParams({ from, to })}`);
  const sort = Object.hasOwn(orders, params.get('sort')) ? params.get('sort') : '';
  const sorted = (rows) => (sort ? rows.toSorted(orders[sort]) : rows);
  const choose = (choice) => setParams({ from, to, ...(sort && { sort }), ...choice }, { replace: true });
  const change = (field) => (event) => choose({ [field]: event.target.value });

  return (
    <AdminPage title="Seats sold">
      <div className="flex flex-wrap gap-4">
        <Input label="Shows from" type="date" value={from} max={to} onChange={change('from')} />
        <Input label="Shows until" type="date" value={to} min={from} onChange={change('to')} />
        <Select label="Films, cinemas and screens" value={sort} onChange={change('sort')} options={sorts} />
      </div>
      <QuickDates choices={quick} from={from} to={to} onChoose={choose} />
      <div className="mt-8">
        <Loaded request={report}>
          {({ total, attendance, weekdays: days, times: parts, formats, languages, screens, movies, cinemas }) =>
            total.shows === 0 ? (
              <EmptyState title="No showtimes in these dates" message="Choose other dates to see how full the shows were." />
            ) : (
              <>
                <p className="font-display text-6xl font-bold">{percent.format(share(total))}</p>
                <p className="mt-2 text-haze">
                  {count.format(total.sold)} of {count.format(total.seats)} seats sold in {count.format(total.shows)} {total.shows === 1 ? 'showtime' : 'showtimes'}. Shows that have not begun can still sell more.
                </p>
                {attendance.sold > 0 && (
                  <p className="mt-1">
                    {count.format(attendance.arrived)} of {count.format(attendance.sold)} tickets for shows that are over were checked in, {percent.format(attendance.arrived / attendance.sold)}
                  </p>
                )}
                <SeatingTable title="By weekday" column="Weekday" rows={days} nameOf={(row) => weekdays[row.id - 1]} />
                <SeatingTable title="By time of day" column="Time" rows={parts} nameOf={(row) => times[row.id]} />
                {formats.length > 1 && <SeatingTable title="By format" column="Format" rows={formats} nameOf={(row) => row.id} />}
                {languages.length > 1 && <SeatingTable title="By language" column="Language" rows={languages} nameOf={(row) => formatLanguage(row.id)} />}
                <SeatingTable title="By movie" column="Movie" rows={sorted(movies)} nameOf={(row) => row.name} />
                <DownloadButton what="films" column="Movie" rows={sorted(movies)} dates={`${from}-to-${to}`} nameOf={(row) => row.name} />
                <SeatingTable title="By cinema" column="Cinema" rows={sorted(cinemas)} nameOf={(row) => `${row.name}, ${row.city}`} />
                <DownloadButton what="cinemas" column="Cinema" rows={sorted(cinemas)} dates={`${from}-to-${to}`} nameOf={(row) => `${row.name}, ${row.city}`} />
                {/* With one screen each, the cinemas already say it. */}
                {screens.length > cinemas.length && <SeatingTable title="By screen" column="Screen" rows={sorted(screens)} nameOf={(row) => `${row.cinema}, ${row.name}`} />}
              </>
            )
          }
        </Loaded>
      </div>
    </AdminPage>
  );
}
