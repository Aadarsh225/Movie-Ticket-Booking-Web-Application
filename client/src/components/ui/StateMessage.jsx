import Button from './Button.jsx';

// `page` marks a message that fills the whole page, whose title is then the main heading.
function StateMessage({ title, message, children, page = false, ...props }) {
  const Heading = page ? 'h1' : 'h2';
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center" {...props}>
      <Heading className="text-4xl">{title}</Heading>
      <p className="mt-3 text-haze">{message}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

export function EmptyState(props) {
  return <StateMessage {...props} />;
}

export function ErrorState({ title = 'This could not be loaded', message, onRetry, page }) {
  return (
    <StateMessage role="alert" page={page} title={title} message={message}>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </StateMessage>
  );
}
