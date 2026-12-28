import { useToast } from '../../context/toast-context.js';
import { api } from '../../lib/api.js';
import { saveFile } from '../../lib/download.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

export default function MyData() {
  const { busy, error, submit } = useSubmit();
  const notify = useToast();

  async function download() {
    const data = await submit(() => api.get('/me/data'));
    if (!data) return;
    saveFile('my-data.json', 'application/json', JSON.stringify(data, null, 2));
    notify('Your data was downloaded.');
  }

  return (
    <section aria-labelledby="my-data" className="mt-6 rounded-xl bg-midnight p-5 sm:p-7">
      <h2 id="my-data" className="text-3xl">
        Your data
      </h2>
      <p className="mt-1 max-w-prose text-haze">Download a file with everything this site keeps about you, such as your bookings, reviews and messages. It opens in any text editor. Your password and sign-in details are not in it, because our sign-in service, Clerk, keeps those.</p>
      {error && (
        <p role="alert" className="mt-3 text-blush">
          {error.message}
        </p>
      )}
      <Button variant="secondary" loading={busy} onClick={download} className="mt-4">
        Download my data
      </Button>
    </section>
  );
}
