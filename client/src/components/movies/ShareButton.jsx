import { useToast } from '../../context/toast-context.js';
import Button from '../ui/Button.jsx';

// Opens the sharing menu of the device, or copies the link where there is none.
export default function ShareButton({ title }) {
  const notify = useToast();

  async function share() {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
        notify('Link copied');
      }
    } catch (error) {
      // Closing the menu is not a failure.
      if (error.name !== 'AbortError') notify('The link could not be shared. Copy it from the address bar.', 'error');
    }
  }

  return (
    <Button variant="secondary" onClick={share}>
      Share
    </Button>
  );
}
