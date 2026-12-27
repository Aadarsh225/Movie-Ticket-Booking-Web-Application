import Skeleton from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateMessage.jsx';

// Shows the loading and error states of a useApi request, then its data.
export default function Loaded({ request: { data, error, reload }, children }) {
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (data) return children(data);
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-64" />
    </div>
  );
}
