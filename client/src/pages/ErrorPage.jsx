import { ErrorState } from '../components/ui/StateMessage.jsx';

export default function ErrorPage() {
  return (
    <ErrorState page
      title="This page stopped working"
      message="Reload it to continue. Nothing you have already booked is affected."
      onRetry={() => window.location.reload()}
    />
  );
}
