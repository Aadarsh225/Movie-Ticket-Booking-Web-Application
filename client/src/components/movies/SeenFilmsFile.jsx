import { api } from '../../lib/api.js';
import { toCsv } from '../../lib/csv.js';
import { saveFile } from '../../lib/download.js';
import { formatLocalTime } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';

const header = ['Film', 'Times seen', 'Seen last', 'Cinema', 'My stars', 'My review'];

const row = (film) => [film.title, film.visits, formatLocalTime(film.lastSeen), film.lastCinema ?? '', film.myRating ?? '', film.myReview ?? ''];

// Every page of the list with the choices in this query.
async function loadAll(query) {
  const params = new URLSearchParams(query);
  const films = [];
  let pages = 1;
  for (let page = 1; page <= pages; page += 1) {
    params.set('page', page);
    const { data } = await api.get(`/me/films?${params}`);
    films.push(...data.items);
    pages = data.pages;
  }
  return { data: films };
}

export default function SeenFilmsFile({ query }) {
  const { busy, error, submit } = useSubmit();

  async function download() {
    const films = await submit(() => loadAll(query));
    if (films) saveFile('films-seen.csv', 'text/csv', toCsv([header, ...films.map(row)]));
  }

  return (
    <div className="mt-6">
      <Button variant="secondary" loading={busy} onClick={download}>
        Download these films as spreadsheet
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-blush">
          {error.message}
        </p>
      )}
    </div>
  );
}
