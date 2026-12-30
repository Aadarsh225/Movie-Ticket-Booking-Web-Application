import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import Button from '../src/components/ui/Button.jsx';
import Input from '../src/components/ui/Input.jsx';
import Modal from '../src/components/ui/Modal.jsx';
import { ErrorState } from '../src/components/ui/StateMessage.jsx';
import { useToast } from '../src/context/toast-context.js';
import ToastProvider from '../src/context/ToastProvider.jsx';

test('a loading button cannot be pressed twice', async () => {
  const onClick = vi.fn();
  render(<Button loading onClick={onClick}>Pay</Button>);
  await userEvent.click(screen.getByRole('button', { name: 'Pay' }));
  expect(onClick).not.toHaveBeenCalled();
});

test('a button with a destination is a link', () => {
  render(<Button to="/movies">Browse movies</Button>, { wrapper: MemoryRouter });
  expect(screen.getByRole('link', { name: 'Browse movies' })).toHaveAttribute('href', '/movies');
});

test('an input exposes its error to assistive technology', () => {
  render(<Input label="City" error="Enter a city" />);
  const input = screen.getByLabelText('City');
  expect(input).toBeInvalid();
  expect(input).toHaveAccessibleDescription('Enter a city');
});

test('a modal opens and closes from its button, backdrop and Escape', async () => {
  const onClose = vi.fn();
  const { rerender } = render(<Modal open={false} onClose={onClose} title="Cancel booking">Sure?</Modal>);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  rerender(<Modal open onClose={onClose} title="Cancel booking">Sure?</Modal>);
  const dialog = screen.getByRole('dialog', { name: 'Cancel booking' });
  await userEvent.click(screen.getByText('Sure?'));
  expect(onClose).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  await userEvent.click(dialog);
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(onClose).toHaveBeenCalledTimes(3);
});

test('an error state offers a retry', async () => {
  const onRetry = vi.fn();
  render(<ErrorState message="Check your connection." onRetry={onRetry} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Check your connection.');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalledOnce();
});

test('a notification appears, then removes itself', () => {
  vi.useFakeTimers();
  try {
    function Trigger() {
      const notify = useToast();
      return <button onClick={() => notify('Seats saved')}>Save</button>;
    }
    render(<ToastProvider><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('status')).toHaveTextContent('Seats saved');
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByText('Seats saved')).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test('a long text says how many characters are left, but only near the limit', () => {
  const { container, rerender } = render(<Input label="Story" multiline maxLength={200} defaultValue="Once" />);
  const field = screen.getByLabelText('Story');
  const spoken = container.querySelector('[aria-live]');
  fireEvent.input(field, { target: { value: 'a'.repeat(100) } });
  expect(spoken).toBeEmptyDOMElement();
  fireEvent.input(field, { target: { value: 'a'.repeat(101) } });
  expect(screen.getByText('99 characters left')).toBeInTheDocument();
  expect(spoken).toHaveTextContent('Fewer than 100 characters left');
  fireEvent.input(field, { target: { value: 'a'.repeat(199) } });
  expect(screen.getByText('1 character left')).toBeInTheDocument();
  expect(spoken).toHaveTextContent('Fewer than 20 characters left');
  // A text that was put there by a button can be longer than the browser lets people type.
  rerender(<Input label="Story" multiline maxLength={200} value={'a'.repeat(203)} onChange={() => {}} />);
  expect(screen.getByText('3 characters too many')).toBeInTheDocument();
  expect(spoken).toHaveTextContent('The text is too long');
  rerender(<Input label="Name" maxLength={5} value="Asha" onChange={() => {}} />);
  expect(screen.queryByText(/characters? left/)).not.toBeInTheDocument();
});
