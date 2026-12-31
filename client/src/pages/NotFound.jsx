import MovieSearch from '../components/movies/MovieSearch.jsx';
import Button from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/StateMessage.jsx';

export default function NotFound() {
  return (
    <>
      <title>Page not found | Movie Ticket Booking</title>
      <EmptyState page title="Page not found" message="The link may be old or mistyped. If you were looking for a film, search for it below.">
        <Button to="/">Go to the home page</Button>
      </EmptyState>
      <MovieSearch />
    </>
  );
}
