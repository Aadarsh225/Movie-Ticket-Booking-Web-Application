import { useNavigate } from 'react-router';
import Button from '../ui/Button.jsx';
import MovieSearchField from './MovieSearchField.jsx';

// Leads to the list of films with what was typed.
export default function MovieSearch() {
  const navigate = useNavigate();

  function search(event) {
    event.preventDefault();
    const q = new FormData(event.currentTarget).get('q').trim();
    navigate(q ? `/movies?${new URLSearchParams({ q })}` : '/movies');
  }

  return (
    <form role="search" onSubmit={search} className="mx-auto mt-10 flex max-w-2xl items-end gap-2 px-4 sm:px-6">
      <MovieSearchField label="Search for a movie or actor" />
      <Button type="submit">Search</Button>
    </form>
  );
}
