import { useToast } from '../../context/toast-context.js';
import Button from '../ui/Button.jsx';

// Opens the sharing menu of the device, or copies the text and link where there is none. Without a `url` it shares this page.
export default function ShareButton({ title, text, url = window.location.origin + window.location.pathname, label = 'Share' }) {
  const notify = useToast();

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title, text, url });
      } else {
        await navigator.clipboard.writeText(text ? `${text}\n${url}` : url);
        notify(text ? 'Copied. Paste it into a message.' : 'Link copied');
      }
    } catch (error) {
      // Closing the menu is not a failure.
      if (error.name !== 'AbortError') notify(text ? 'Your browser does not allow sharing here.' : 'The link could not be shared. Copy it from the address bar.', 'error');
    }
  }

  return (
    <Button variant="secondary" onClick={share}>
      {label}
    </Button>
  );
}
