import { useToast } from '../../context/toast-context.js';
import Button from './Button.jsx';

// With a label, the button says what is copied instead of the text itself.
export default function CopyButton({ text, label, className }) {
  const notify = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${text} was copied.`);
    } catch {
      notify('Your browser does not allow copying here. Select the text instead.', 'error');
    }
  }

  return (
    <Button variant="secondary" className={className} aria-label={label ? undefined : `Copy ${text}`} onClick={copy}>
      {label ?? 'Copy'}
    </Button>
  );
}
