import { render, screen } from '@testing-library/react';
import ShowsByDay from '../src/components/movies/ShowsByDay.jsx';

afterEach(() => vi.useRealTimers());

test('today and tomorrow are marked by the calendar in India', () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T17:00:00Z') });
  // Half an hour past midnight in India is tomorrow, though it is still the 10th elsewhere.
  const shows = ['2027-01-10T17:30:00Z', '2027-01-10T19:00:00Z', '2027-01-12T10:00:00Z'].map((startsAt) => ({ id: startsAt, startsAt }));
  render(<ShowsByDay shows={shows}>{(items) => <p>{items.length} here</p>}</ShowsByDay>);
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Sun, 10 Jan (today)', 'Mon, 11 Jan (tomorrow)', 'Tue, 12 Jan']);
  expect(screen.getByText('1 here')).toBeInTheDocument();
});
