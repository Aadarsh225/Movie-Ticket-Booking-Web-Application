import Button from './Button.jsx';

function StateMessage({ title, message, children, ...props }) {
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center" {...props}>
      <h2 className="text-4xl">{title}</h2>
      <p className="mt-3 text-haze">{message}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

export function EmptyState(props) {
  return <StateMessage {...props} />;
}

export function ErrorState({ title = 'This could not be loaded', message, onRetry }) {
  return (
    <StateMessage role="alert" title={title} message={message}>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </StateMessage>
  );
}
