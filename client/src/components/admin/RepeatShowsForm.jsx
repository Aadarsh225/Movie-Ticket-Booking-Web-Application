import { api, fieldError } from '../../lib/api.js';
import { indianDate } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';

const count = (number) => `${number} ${number === 1 ? 'showtime' : 'showtimes'}`;

// Copies one day's showtimes to the days after it. `onDone` gets a sentence about the result.
export default function RepeatShowsForm({ date, cinemaId, cinemaOptions, onDone }) {
  const { busy, error, submit } = useSubmit();

  async function repeat(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { date: data.get('date'), days: Number(data.get('days')), cinemaId: data.get('cinemaId') || undefined };
    const result = await submit(() => api.post('/admin/shows/repeat', values));
    if (result) onDone(`${count(result.added)} added.${result.skipped ? ` ${count(result.skipped)} left out.` : ''}`);
  }

  return (
    <form onSubmit={repeat} className="space-y-4">
      <p className="text-haze">Adds the same films, times and prices to the days that follow. Anything that no longer fits is left out: a busy or closed screen, a hidden film or a time that has passed.</p>
      <Input label="Day to repeat" type="date" name="date" required defaultValue={date || indianDate(new Date())} error={fieldError(error, 'date')} />
      <Input label="Number of days to fill" type="number" name="days" required min={1} max={14} defaultValue={7} error={fieldError(error, 'days')} />
      <Select label="Cinema to repeat" name="cinemaId" defaultValue={cinemaId} options={cinemaOptions} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Repeat showtimes
      </Button>
    </form>
  );
}
