import { useState } from 'react';
import { api, fieldError } from '../../lib/api.js';
import { formats } from '../../lib/formats.js';
import { formatShowTime, fromTimeField, toTimeField } from '../../lib/format.js';
import { languageOptions } from '../../lib/languages.js';
import { useApi } from '../../lib/useApi.js';
import { useSubmit } from '../../lib/useSubmit.js';
import { categories } from '../seats/categories.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';
import Loaded from './Loaded.jsx';

function readPrices(data) {
  return Object.fromEntries(Object.keys(categories).map((category) => [category, Math.round(Number(data.get(category)) * 100)]));
}

const readVersion = (data) => ({ format: data.get('format'), language: data.get('language') || undefined, subtitles: data.get('subtitles') || null, note: data.get('note') || null });

// What else runs on the screen that day, so a free time can be chosen. An extra: nothing appears until both are known, or when it cannot be loaded.
function PlannedShows({ screenId, date, ownId }) {
  const { data } = useApi(`/admin/shows/day?${new URLSearchParams({ date })}`);
  if (!data?.items) return null;
  const others = (data.items.find((screen) => screen.id === screenId)?.shows ?? []).filter((show) => show.id !== ownId);
  if (others.length === 0) return <p>Nothing else is planned on this screen that day.</p>;
  return (
    <>
      <p>Already on this screen that day, each with 15 minutes for cleaning after it:</p>
      <ul className="mt-1 list-inside list-disc">
        {others.map((show) => (
          <li key={show.id}>
            {formatShowTime(show.startsAt)} to {formatShowTime(show.endsAt)}, {show.movie.title}
          </li>
        ))}
      </ul>
    </>
  );
}

// Time, format, language and price fields, with anything else the form needs placed above them. `ownId` is the showtime being changed.
function Fields({ show, ownId, children, onSubmit }) {
  const { busy, error, submit } = useSubmit();
  const [place, setPlace] = useState({ screenId: show?.screen.id, date: show && toTimeField(show.startsAt).slice(0, 10) });

  function follow(event) {
    const data = new FormData(event.currentTarget);
    const next = { screenId: data.get('screenId') ?? show.screen.id, date: data.get('startsAt').slice(0, 10) };
    if (next.screenId !== place.screenId || next.date !== place.date) setPlace(next);
  }

  function send(event) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget), submit);
  }

  return (
    <form onSubmit={send} onChange={follow} className="space-y-4">
      {children}
      <Input label="Starts at (Indian time)" type="datetime-local" name="startsAt" required defaultValue={show && toTimeField(show.startsAt)} error={fieldError(error, 'startsAt')} />
      <div aria-live="polite" className="text-sm text-haze empty:hidden">
        {place.screenId && place.date && <PlannedShows {...place} ownId={ownId} />}
      </div>
      <Select label="Format" name="format" defaultValue={show?.format} options={formats.map((format) => [format, format])} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Language" name="language" defaultValue={show?.language} options={show ? languageOptions(show.language) : [['', "The film's own language"], ...languageOptions()]} />
        <Select label="Subtitles" name="subtitles" defaultValue={show?.subtitles ?? ''} options={[['', 'None'], ...languageOptions(show?.subtitles)]} />
      </div>
      <Input label="Note for customers" name="note" maxLength={100} defaultValue={show?.note ?? ''} hint="Such as Talk with the director after the film. Leave it empty for none." error={fieldError(error, 'note')} />
      <fieldset>
        <legend className="mb-1.5 font-medium">Prices in rupees</legend>
        <div className="grid grid-cols-3 gap-3">
          {Object.entries(categories).map(([category, { label }]) => (
            <Input key={category} label={label} type="number" name={category} required min={1} max={100000} step="0.01" defaultValue={show && show.prices[category] / 100} error={fieldError(error, `prices.${category}`)} />
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save showtime
      </Button>
    </form>
  );
}

// A chosen value that is no longer offered must be replaced on purpose, not by the first option.
const startWith = (options, value) => (!value || options.some(([id]) => id === value) ? { options, defaultValue: value } : { options: [['', 'Choose one'], ...options], defaultValue: '' });

// `like` is a showtime whose details fill the form.
export function NewShowForm({ like, onSaved }) {
  // shortcut: offers the 100 movies added last; add a search field when the cinema shows more than that.
  const movies = useApi('/admin/movies?limit=100');
  const cinemas = useApi('/admin/cinemas');

  async function save(data, submit) {
    const values = { movieId: data.get('movieId'), screenId: data.get('screenId'), startsAt: fromTimeField(data.get('startsAt')), ...readVersion(data), prices: readPrices(data) };
    const show = await submit(() => api.post('/admin/shows', values));
    if (show) onSaved();
  }

  return (
    <Loaded request={movies}>
      {({ items }) => (
        <Loaded request={cinemas}>
          {(list) => {
            const movieOptions = items.filter((movie) => movie.isActive).map((movie) => [movie.id, movie.title]);
            const screenOptions = list.items
              .filter((cinema) => cinema.isActive)
              .flatMap((cinema) => cinema.screens.filter((screen) => screen.isActive).map((screen) => [screen.id, `${cinema.name}, ${cinema.city}: ${screen.name}`]));
            if (!movieOptions.length || !screenOptions.length) return <p>Add a visible movie and an open screen first.</p>;
            return (
              <Fields show={like} onSubmit={save}>
                <Select label="Movie" name="movieId" required {...startWith(movieOptions, like?.movie.id)} />
                <Select label="Screen" name="screenId" required {...startWith(screenOptions, like?.screen.id)} />
              </Fields>
            );
          }}
        </Loaded>
      )}
    </Loaded>
  );
}

export function EditShowForm({ show, onSaved }) {
  async function save(data, submit) {
    const values = { ...readVersion(data), prices: readPrices(data) };
    // An unchanged time is left out, because the time of a booked show may not change.
    if (data.get('startsAt') !== toTimeField(show.startsAt)) values.startsAt = fromTimeField(data.get('startsAt'));
    const saved = await submit(() => api.patch(`/admin/shows/${show.id}`, values));
    if (saved) onSaved();
  }

  return (
    <Fields show={show} ownId={show.id} onSubmit={save}>
      <p className="text-haze">
        {show.movie.title} at {show.cinema.name}, {show.screen.name}. New prices apply to new bookings only.
      </p>
    </Fields>
  );
}
