import { useToast } from '../../context/toast-context.js';
import Button from './Button.jsx';

export default function CopyButton({ text, className }) {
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
    <Button variant="secondary" className={className} aria-label={`Copy ${text}`} onClick={copy}>
      Copy
    </Button>
  );
}
