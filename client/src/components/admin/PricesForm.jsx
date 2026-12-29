import { api, fieldError } from '../../lib/api.js';
import { indianDate } from '../../lib/format.js';
import { useSubmit } from '../../lib/useSubmit.js';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';

// Makes the showtimes of some days dearer or cheaper. `onDone` gets a sentence about the result.
export default function PricesForm({ date, cinemaId, movieId, cinemaOptions, onDone }) {
  const { busy, error, submit } = useSubmit();
  const day = date || indianDate(new Date());

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = { from: data.get('from'), to: data.get('to'), cinemaId: data.get('cinemaId') || undefined, movieId: movieId || undefined, percent: Number(data.get('percent')) };
    const result = await submit(() => api.post('/admin/shows/prices', values));
    if (result) onDone(result.changed === 1 ? '1 showtime has new prices.' : `${result.changed} showtimes have new prices.`);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <p className="text-haze">Changes every seat price of the upcoming showtimes on these days, rounded to whole rupees. Seats that are already booked keep their price.</p>
      {movieId && <p>Only showtimes of the film you chose in the list are changed.</p>}
      <Input label="First day" type="date" name="from" required defaultValue={day} error={fieldError(error, 'from')} />
      <Input label="Last day" type="date" name="to" required defaultValue={day} error={fieldError(error, 'to')} />
      <Select label="Cinema" name="cinemaId" defaultValue={cinemaId} options={cinemaOptions} />
      <Input label="Change in percent" type="number" name="percent" required min={-50} max={100} hint="Such as -20 for 20% less, or 10 for 10% more" error={fieldError(error, 'percent')} />
      {error && (
        <p role="alert" className="text-blush">
          {error.message}
        </p>
      )}
      <Button type="submit" loading={busy}>
        Save new prices
      </Button>
    </form>
  );
}
