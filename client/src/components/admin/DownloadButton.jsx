import { useToast } from '../../context/toast-context.js';
import { api, describeError } from '../../lib/api.js';
import { saveFile } from '../../lib/download.js';
import { indianDate } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

// Downloads everything that matches the filters of a list, not only this page.
export default function DownloadButton({ path, name, filters }) {
  const { busy, submit } = useSubmit();
  const notify = useToast();

  async function download() {
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    const text = await submit(async () => {
      try {
        return await api.get(`${path}?${params}`);
      } catch (failure) {
        notify(describeError(failure).message, 'error');
        throw failure;
      }
    });
    // The first character tells Excel that the text is Unicode.
    if (text) saveFile(`${name}-${indianDate(new Date())}.csv`, 'text/csv', `\uFEFF${text}`);
  }

  return (
    <Button variant="secondary" loading={busy} onClick={download}>
      Download as spreadsheet
    </Button>
  );
}
