import Button from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/StateMessage.jsx';

export default function NotFound() {
  return (
    <>
      <title>Page not found | Movie Ticket Booking</title>
      <EmptyState page title="Page not found" message="The link may be old or mistyped.">
        <Button to="/">Go to the home page</Button>
      </EmptyState>
    </>
  );
}
