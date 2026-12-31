import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import AdminPage from '../../components/admin/AdminPage.jsx';
import Loaded from '../../components/admin/Loaded.jsx';
import Table from '../../components/admin/Table.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import QuickDates from '../../components/ui/QuickDates.jsx';
import Select from '../../components/ui/Select.jsx';
import { EmptyState } from '../../components/ui/StateMessage.jsx';
import { formatReleaseDate, formatShowTime, indianDate } from '../../lib/format.js';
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

const MINUTE = 60_000;

// Moves on by itself, so a screen in the office stays right.
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const count = new Intl.NumberFormat('en-IN');
const percent = new Intl.NumberFormat('en-IN', { style: 'percent' });

function DayTotal({ halls }) {
  const shows = halls.flatMap((hall) => hall.shows);
  const free = halls.filter((hall) => hall.shows.length === 0).length;
  const sum = (name) => shows.reduce((total, show) => total + show[name], 0);
  const [sold, seats] = [sum('soldSeats'), sum('seatCount')];
  return (
    <div className="mb-4">
      <p className="text-lg">
        {shows.length} {shows.length === 1 ? 'showtime' : 'showtimes'}, {count.format(sold)} of {count.format(seats)} seats sold ({percent.format(seats && sold / seats)})
      </p>
      {free > 0 && (
        <p className="text-haze">
          {free} of {halls.length} screens {free === 1 ? 'has' : 'have'} no showtimes
        </p>
      )}
    </div>
  );
}

// Leads to the door list.
function ShowBlock({ show, hours, now }) {
  const percent = (from, to) => `${((to - from) / (hours.length * HOUR)) * 100}%`;
  const start = Math.max(time(show.startsAt), hours.start);
  const isRunning = time(show.startsAt) <= now && now < time(show.endsAt);
  const details = `${isRunning ? 'running now, ' : ''}${formatShowTime(show.startsAt)} to ${formatShowTime(show.endsAt)}, ${describeVersion(show)}, ${show.soldSeats} of ${show.seatCount} sold`;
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
  const now = useNow();
  const passed = (now - hours.start) / (hours.length * HOUR);
  // Two hours apart, so the labels never touch.
  const marks = Array.from({ length: Math.ceil(hours.length / 2) }, (_, index) => index * 2);
  return (
    <div role="region" aria-label="Day plan" tabIndex={0} className="overflow-x-auto rounded-xl bg-midnight p-5 print:hidden">
      <div className="relative min-w-4xl">
        {/* The shows that run now say so themselves. */}
        {passed >= 0 && passed <= 1 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 left-36 z-10">
            <div style={{ left: `${passed * 100}%` }} className="absolute inset-y-0 border-l-2 border-screen">
              <span className="absolute -top-4 -translate-x-1/2 rounded-sm bg-screen px-1.5 text-xs font-semibold text-ink">Now</span>
            </div>
          </div>
        )}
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
                      <ShowBlock key={show.id} show={show} hours={hours} now={now} />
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

// On paper the blocks of the timeline would be too narrow for their titles, so each cinema gets a list instead.
function PrintedPlan({ halls, date }) {
  const shows = halls.flatMap((hall) => hall.shows.map((show) => ({ ...show, hall }))).toSorted((a, b) => time(a.startsAt) - time(b.startsAt));
  return (
    <div className="hidden print:block">
      <p>{formatReleaseDate(date)}</p>
      {[...groupBy(shows, (show) => show.hall.cinema.id).values()].map((group) => {
        const { id, name, city } = group[0].hall.cinema;
        return (
          <div key={id} className="mt-6">
            <p className="font-display text-2xl font-bold">
              {name}, {city}
            </p>
            <Table label={`Showtimes at ${name}, ${city}`} columns={['Time', 'Screen', 'Film', 'Sold']}>
              {group.map((show) => (
                <tr key={show.id}>
                  <td className="whitespace-nowrap">
                    {formatShowTime(show.startsAt)} to {formatShowTime(show.endsAt)}
                  </td>
                  <td>{show.hall.name}</td>
                  <td>
                    {show.movie.title}
                    <span className="block text-sm text-haze">{describeVersion(show)}</span>
                  </td>
                  <td className="whitespace-nowrap">
                    {show.soldSeats} of {show.seatCount}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        );
      })}
    </div>
  );
}

export default function DayPlan() {
  const [params, setParams] = useSearchParams();
  const today = indianDate(new Date());
  const tomorrow = moveDay(today, 1);
  const date = params.get('date') || today;
  const cinemaId = params.get('cinemaId') ?? '';
  const cinemas = useApi('/admin/cinemas').data?.items ?? [];
  const plan = useApi(`/admin/shows/day?${new URLSearchParams({ date })}`);
  const change = (changes) => setParams(new URLSearchParams(Object.entries({ date: params.get('date'), cinemaId, ...changes }).filter(([, value]) => value)), { replace: true });
  const go = (next) => change({ date: next });

  return (
    <AdminPage
      title="Day plan"
      actions={
        <div className="flex flex-wrap gap-3 print:hidden">
          <Button variant="secondary" onClick={() => window.print()}>
            Print plan
          </Button>
          <Button to={`/admin/shows?${new URLSearchParams({ date, ...(cinemaId && { cinemaId }) })}`}>Change showtimes</Button>
        </div>
      }
    >
      <div className="mb-6 flex print:hidden flex-wrap items-end gap-3">
        <Button variant="secondary" onClick={() => go(moveDay(date, -1))}>
          Day before
        </Button>
        <Input label="Date" type="date" value={date} onChange={(event) => go(event.target.value)} />
        <Button variant="secondary" onClick={() => go(moveDay(date, 1))}>
          Day after
        </Button>
        <QuickDates choices={[['Today', today, today], ['Tomorrow', tomorrow, tomorrow]]} from={date} to={date} onChoose={({ from }) => go(from)} />
        {cinemas.length > 1 && <Select label="Cinema" value={cinemaId} onChange={(event) => change({ cinemaId: event.target.value })} options={[['', 'All cinemas'], ...cinemas.map(({ id, name, city }) => [id, `${name}, ${city}`])]} />}
      </div>
      <Loaded request={plan}>
        {({ items }) => {
          const halls = cinemaId ? items.filter((hall) => hall.cinema.id === cinemaId) : items;
          return halls.some((hall) => hall.shows.length > 0) ? (
            <>
              <DayTotal halls={halls} />
              <Timeline halls={halls} midnight={time(`${date}T00:00:00+05:30`)} />
              <PrintedPlan halls={halls} date={date} />
            </>
          ) : (
            <EmptyState title="No showtimes on this day" message={cinemaId ? 'Choose another day or cinema, or add showtimes.' : 'Choose another day, or add showtimes.'} />
          );
        }}
      </Loaded>
    </AdminPage>
  );
}
