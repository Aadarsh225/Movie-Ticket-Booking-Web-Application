import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';

export default function SearchForm({ label, value, onSearch }) {
  function submit(event) {
    event.preventDefault();
    onSearch(new FormData(event.currentTarget).get('q').trim());
  }

  return (
    <form role="search" onSubmit={submit} className="mb-6 flex max-w-lg items-end gap-3">
      <Input key={value} label={label} name="q" type="search" defaultValue={value} maxLength={100} className="flex-1" />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}
