import { useApi } from '../../lib/useApi.js';
import NextFilm from './NextFilm.jsx';
import UnfinishedBooking from './UnfinishedBooking.jsx';

// What a customer still has to do or to see. Nothing when there is neither, or when it cannot be loaded.
export default function HomeBookings() {
  // The earliest show comes first.
  const { data, reload } = useApi('/bookings?limit=50');
  const bookings = data?.items ?? [];
  const [unfinished] = bookings.filter(({ status }) => status === 'pending').toSorted((a, b) => a.secondsLeft - b.secondsLeft);
  const next = bookings.find(({ status }) => status === 'confirmed');
  return (
    <>
      {unfinished && <UnfinishedBooking booking={unfinished} onEnd={reload} />}
      {next && <NextFilm booking={next} />}
    </>
  );
}
