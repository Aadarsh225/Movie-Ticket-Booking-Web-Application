import { Link, useSearchParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { formatShowTime, indianDate } from '../../lib/format.js';
import { describeVersion } from '../../lib/formats.js';
import { groupBy } from '../../lib/groupBy.js';
import { useApi } from '../../lib/useApi.js';

const HOUR = 60 * 60 * 1000;
const time = (instant) => new Date(instant).getTime();
const moveDay = (date, days) => new Date(time(date) + days * 24 * HOUR).toISOString().slice(0, 10);

// Whole hours around every show of the day. A show from the evening before is cut off at midnight.
function hoursOf(shows, midnight) {
  const first = Math.max(0, Math.floor((Math.min(...shows.map((show) => time(show.startsAt))) - midnight) / HOUR));
  const last = Math.ceil((Math.max(...shows.map((show) => time(show.endsAt))) - midnight) / HOUR);
  return { start: midnight + first * HOUR, length: last - first };
}

// Leads to the door list.
function ShowBlock({ show, hours }) {
  const percent = (from, to) => `${((to - from) / (hours.length * HOUR)) * 100}%`;
  const start = Math.max(time(show.startsAt), hours.start);
  const details = `${formatShowTime(show.startsAt)} to ${formatShowTime(show.endsAt)}, ${describeVersion(show)}, ${show.soldSeats} of ${show.seatCount} sold`;
  return (
    <li title={`${show.movie.title}, ${details}`} style={{ left: percent(hours.start, start), width: percent(start, time(show.endsAt)) }} className="absolute inset-y-0 overflow-hidden rounded-md border-l-4 border-marquee bg-velvet hover:bg-seam">
      <Link to={`/admin/shows/${show.id}/door`} className="block size-full px-2 py-1.5 -outline-offset-3">
        <span className="block truncate text-sm font-semibold">{show.movie.title}</span>
        <span aria-hidden="true" className="block truncate text-sm text-haze">
          {formatShowTime(show.startsAt)}
        </span>
        <span className="sr-only">{details}</span>
      </Link>
    </li>
  );
}

function Timeline({ halls, midnight }) {
  const hours = hoursOf(halls.flatMap((hall) => hall.shows), midnight);
  // Two hours apart, so the labels never touch.
  const marks = Array.from({ length: Math.ceil(hours.length / 2) }, (_, index) => index * 2);
  return (
    <div role="region" aria-label="Day plan" tabIndex={0} className="overflow-x-auto rounded-xl bg-midnight p-5">
      <div className="min-w-4xl">
        <div aria-hidden="true" className="relative ml-36 h-6 text-sm text-haze">
          {marks.map((hour) => (
            <span key={hour} style={{ left: `${(hour / hours.length) * 100}%` }} className="absolute border-l border-seam pl-1.5 whitespace-nowrap">
              {formatShowTime(hours.start + hour * HOUR)}
            </span>
          ))}
        </div>
        {[...groupBy(halls, (hall) => hall.cinema.id).values()].map((group) => (
          <section key={group[0].cinema.id} className="mt-5">
            <h2 className="text-2xl">
              {group[0].cinema.name}, {group[0].cinema.city}
            </h2>
            {group.map((hall) => (
              <div key={hall.id} className="mt-2 flex items-center">
                <h3 className="w-36 shrink-0 truncate pr-3 font-sans text-base font-medium" title={hall.name}>
                  {hall.name}
                </h3>
                {hall.shows.length === 0 ? (
                  <p className="flex h-14 flex-1 items-center rounded-md bg-ink px-3 text-haze">No showtimes</p>
                ) : (
                  <ul className="relative h-14 flex-1 rounded-md bg-ink">
                    {hall.shows.map((show) => (
                      <ShowBlock key={show.id} show={show} hours={hours} />
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function DayPlan() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || indianDate(new Date());
  const plan = useApi(`/admin/shows/day?${new URLSearchParams({ date })}`);
  const go = (next) => setParams(next ? { date: next } : {}, { replace: true });

  return (
    <AdminPage title="Day plan" actions={<Button to={`/admin/shows?${new URLSearchParams({ date })}`}>Change showtimes</Button>}>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <Button variant="secondary" onClick={() => go(moveDay(date, -1))}>
          Day before
        </Button>
        <Input label="Date" type="date" value={date} onChange={(event) => go(event.target.value)} />
        <Button variant="secondary" onClick={() => go(moveDay(date, 1))}>
          Day after
        </Button>
      </div>
      <Loaded request={plan}>
        {({ items }) =>
          items.some((hall) => hall.shows.length > 0) ? (
            <Timeline halls={items} midnight={time(`${date}T00:00:00+05:30`)} />
          ) : (
            <EmptyState title="No showtimes on this day" message="Choose another day, or add showtimes." />
          )
        }
      </Loaded>
    </AdminPage>
  );
}
