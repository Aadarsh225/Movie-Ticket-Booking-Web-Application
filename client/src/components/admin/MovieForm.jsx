import { fieldError } from '../../lib/api.js';
import { certificates } from '../../lib/certificates.js';
import { formatLanguage } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';

const languages = ['en', 'hi', 'or', 'bn', 'ta', 'te', 'ml', 'kn', 'mr', 'gu', 'pa', 'ur', 'ja', 'ko', 'fr', 'es'];

const castLine = ({ name, character }) => (character ? `${name} as ${character}` : name);

// One person per line. Photos are not edited here, so people who stay in the list keep theirs.
function parseCast(text, current) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, ...rest] = line.split(' as ');
      return { name, character: rest.join(' as ') || null, imageUrl: current.find((person) => person.name === name)?.imageUrl ?? null };
    });
}

function readForm(form, movie) {
  const data = new FormData(form);
  const text = (name) => data.get(name).trim();
  const number = (name) => (text(name) ? Number(text(name)) : null);
  return {
    title: text('title'),
    overview: text('overview'),
    genres: text('genres')
      .split(',')
      .map((genre) => genre.trim())
      .filter(Boolean),
    runtime: number('runtime'),
    language: text('language'),
    releaseDate: text('releaseDate'),
    rating: number('rating'),
    certificate: text('certificate') || null,
    popularity: number('popularity') ?? 0,
    cast: parseCast(text('cast'), movie.cast ?? []),
    posterUrl: text('posterUrl') || null,
    backdropUrl: text('backdropUrl') || null,
    trailerUrl: text('trailerUrl') || null,
    isFeatured: data.has('isFeatured'),
    isActive: data.has('isActive'),
  };
}

// `save` sends the values; `movie` holds the starting ones.
export default function MovieForm({ movie = {}, save, onSaved }) {
  const { busy, error, submit } = useSubmit();
  const known = languages.includes(movie.language ?? 'en') ? languages : [movie.language, ...languages];
  const field = (name) => ({ name, defaultValue: movie[name] ?? '', error: fieldError(error, name) });

  async function send(event) {
    event.preventDefault();
    const values = readForm(event.currentTarget, movie);
    const saved = await submit(() => save(values));
    if (saved) onSaved(saved);
  }

  return (
    <form onSubmit={send} className="grid max-w-3xl gap-5 sm:grid-cols-2">
      <Input label="Title" required maxLength={200} className="sm:col-span-2" {...field('title')} />
      <Input label="Overview" multiline rows={5} maxLength={3000} className="sm:col-span-2" {...field('overview')} />
      <Input label="Genres" hint="Separate with commas" className="sm:col-span-2" {...field('genres')} defaultValue={movie.genres?.join(', ')} />
      <Input label="Length in minutes" type="number" required min={1} max={600} {...field('runtime')} />
      <Select label="Language" name="language" defaultValue={movie.language ?? 'en'} options={known.map((code) => [code, formatLanguage(code)])} />
      <Input label="Release date" type="date" required {...field('releaseDate')} />
      <Input label="Rating out of 10" type="number" min={0} max={10} step="any" {...field('rating')} />
      <Select label="Age rating" name="certificate" defaultValue={movie.certificate ?? ''} options={[['', 'Not known'], ...Object.entries(certificates).map(([mark, meaning]) => [mark, `${mark}, ${meaning}`])]} />
      <Input label="Popularity" type="number" min={0} step="any" hint="Higher numbers appear first in lists" {...field('popularity')} />
      <Input label="Poster address" type="url" placeholder="https://" {...field('posterUrl')} />
      <Input label="Wide picture address" type="url" placeholder="https://" {...field('backdropUrl')} />
      <Input label="Trailer address" type="url" placeholder="https://" {...field('trailerUrl')} />
      <Input label="Cast" multiline rows={6} hint="One person per line, such as: Asha Rao as The guard" className="sm:col-span-2" {...field('cast')} defaultValue={movie.cast?.map(castLine).join('\n')} />
      <Checkbox label="Feature on the home page" name="isFeatured" defaultChecked={movie.isFeatured} />
      <Checkbox label="Visible to customers" name="isActive" defaultChecked={movie.isActive ?? true} />
      {error && (
        <p role="alert" className="text-blush sm:col-span-2">
          {error.message}
        </p>
      )}
      <div className="flex gap-3 sm:col-span-2">
        <Button type="submit" loading={busy}>
          Save movie
        </Button>
        <Button variant="quiet" to="/admin/movies">
          Cancel
        </Button>
      </div>
    </form>
  );
}
