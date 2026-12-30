import Button from './Button.jsx';
import Input from './Input.jsx';

export default function SearchForm({ label, value, onSearch, className = 'mb-6' }) {
  function submit(event) {
    event.preventDefault();
    onSearch(new FormData(event.currentTarget).get('q').trim());
  }

  return (
    <form role="search" onSubmit={submit} className={`flex max-w-lg items-end gap-3 ${className}`}>
      <Input key={value} label={label} name="q" type="search" defaultValue={value} maxLength={100} className="flex-1" />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}
