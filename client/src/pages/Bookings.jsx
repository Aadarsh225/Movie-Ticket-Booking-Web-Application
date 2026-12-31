import { Link } from 'react-router';
import BookingsFile from '../components/bookings/BookingsFile.jsx';
import CalendarButton from '../components/bookings/CalendarButton.jsx';
import Countdown from '../components/bookings/Countdown.jsx';
import { statuses } from '../components/bookings/status.js';
import Poster from '../components/movies/Poster.jsx';
import Button from '../components/ui/Button.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import SearchForm from '../components/ui/SearchForm.jsx';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateMessage.jsx';
import { daysAway, formatPrice, formatShowDay, formatShowTime } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { useListParams } from '../lib/useListParams.js';

const tabs = [
  ['upcoming', 'Upcoming'],
  ['past', 'Past'],
  ['cancelled', 'Cancelled or expired'],
];

const nothing = {
  upcoming: ['No upcoming bookings', 'Choose a film and your tickets will appear here.'],
  past: ['No past bookings', 'Films you have seen will appear here.'],
  cancelled: ['No cancelled bookings', 'Bookings that you cancel or do not pay for in time will appear here.'],
};

// `onEnd` is called when the time to pay is up.
function BookingRow({ booking, onEnd }) {
  return (
    <li className="relative flex gap-4 rounded-xl bg-midnight p-4 hover:bg-velvet sm:gap-6">
      <Poster movie={{ title: booking.movieTitle, posterUrl: booking.moviePosterUrl }} className="w-20 shrink-0 self-start sm:w-24" />
      <div className="min-w-0 flex-1">
        <h2 className="text-3xl">
          <Link to={`/bookings/${booking.id}`} className="after:absolute after:inset-0">
            {booking.movieTitle}
          </Link>
        </h2>
        <p className="mt-1">
          {formatShowDay(booking.startsAt)}
          {booking.status === 'confirmed' && new Date(booking.startsAt) > new Date() && ` (${daysAway(booking.startsAt)})`}, {formatShowTime(booking.startsAt)}
        </p>
        <p className="text-haze">
          {booking.cinemaName}, {booking.screenName}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-5">
          <span className={statuses[booking.status].color}>{statuses[booking.status].label}</span>
          <span>
            {booking.seats.length} {booking.seats.length === 1 ? 'seat' : 'seats'}, {formatPrice(booking.total)}
          </span>
          <span className="tracking-wider text-haze">{booking.reference}</span>
        </p>
        {booking.status === 'pending' && (
          <p className="mt-2 flex items-baseline gap-2">
            <Countdown key={booking.secondsLeft} seconds={booking.secondsLeft} onEnd={onEnd} /> left to pay
          </p>
        )}
      </div>
    </li>
  );
}

// Only years with a past booking. An extra: without them the list still works.
function YearChoice({ value, onChange }) {
  const { data } = useApi('/me/habits');
  // A year from the address stays visible, also when nothing was seen in it.
  const years = [...new Set([...(data?.years ?? []), ...(value ? [value] : [])])].sort().reverse();
  if (years.length < 2 && !value) return null;
  return <Select label="Seen in" value={value} onChange={(event) => onChange(event.target.value)} options={[['', 'Any year'], ...years.map((year) => [year, year])]} className="mb-6 max-w-xs" />;
}

export default function Bookings() {
  const { values, page, change, goTo } = useListParams(['when', 'q', 'year']);
  const { q } = values;
  const when = Object.hasOwn(nothing, values.when) ? values.when : 'upcoming';
  const year = when === 'past' ? values.year : '';
  const { data, error, loading, reload } = useApi(`/bookings?${new URLSearchParams({ when, ...(q && { q }), ...(year && { year }), page })}`);

  return (
    <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6">
      <title>My bookings | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">My bookings</h1>
      <Link to="/films-seen" className="mt-2 inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
        Films you have seen
      </Link>
      <div role="group" aria-label="Which bookings to show" className="mt-6 flex flex-wrap gap-2">
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={when === value}
            onClick={() => change({ when: value, year: '' })}
            className={`min-h-11 rounded-md px-4 font-semibold ${when === value ? 'bg-marquee text-ink' : 'bg-midnight hover:bg-velvet'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        <SearchForm label="Film, cinema or booking reference" value={q} onSearch={(text) => change({ q: text })} />
        {when === 'past' && <YearChoice value={year} onChange={(chosen) => change({ year: chosen })} />}
        {loading && (
          <div role="status" className="space-y-4">
            <span className="sr-only">Loading bookings</span>
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        )}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {data?.items.length === 0 && q && (
          <EmptyState title="No booking matches this search" message="Only the bookings chosen above were searched. Try the other two as well.">
            <Button variant="secondary" onClick={() => change({ q: '' })}>
              Clear the search
            </Button>
          </EmptyState>
        )}
        {data?.items.length === 0 && !q && year && <p className="text-haze">You have no past bookings from {year}.</p>}
        {data?.items.length === 0 && !q && !year && (
          <EmptyState title={nothing[when][0]} message={nothing[when][1]}>
            <Button to="/movies?section=now-showing">See what is showing</Button>
          </EmptyState>
        )}
        {data?.items.length > 0 && (
          <>
            <ul className="space-y-4">
              {data.items.map((booking) => (
                <BookingRow key={booking.id} booking={booking} onEnd={reload} />
              ))}
            </ul>
            <Pagination page={page} pages={data.pages} onChange={goTo} />
            {when === 'upcoming' && !q && data.items.some(({ status }) => status === 'confirmed') && (
              <div className="mt-6">
                <CalendarButton />
              </div>
            )}
            <BookingsFile />
          </>
        )}
      </div>
    </div>
  );
}
