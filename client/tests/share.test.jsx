import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ShareButton from '../src/components/movies/ShareButton.jsx';
import CopyButton from '../src/components/ui/CopyButton.jsx';
import ToastProvider from '../src/context/ToastProvider.jsx';

const url = `${window.location.origin}${window.location.pathname}`;

async function press(own) {
  const user = userEvent.setup();
  for (const [name, value] of Object.entries(own)) Object.defineProperty(navigator, name, { value, configurable: true });
  render(
    <ToastProvider>
      <ShareButton title="Night Train" />
    </ToastProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Share' }));
}
afterEach(() => {
  delete navigator.share;
  delete navigator.clipboard;
});

test('the sharing menu of the device is used when there is one, and closing it is not an error', async () => {
  const share = vi.fn().mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }));
  await press({ share });
  expect(share).toHaveBeenCalledWith({ title: 'Night Train', url });
  expect(screen.queryByText(/could not be shared/)).not.toBeInTheDocument();
});

test('otherwise the link is copied', async () => {
  const writeText = vi.fn().mockResolvedValue();
  await press({ share: undefined, clipboard: { writeText } });
  expect(writeText).toHaveBeenCalledWith(url);
  expect(await screen.findByText('Link copied')).toBeInTheDocument();
});

test('a browser that allows neither explains what to do', async () => {
  await press({ share: undefined, clipboard: undefined });
  expect(await screen.findByText(/Copy it from the address bar/)).toBeInTheDocument();
});

test('a code is copied, and a browser that refuses is explained', async () => {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('refused'));
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  render(
    <ToastProvider>
      <CopyButton text="DIWALI25" />
    </ToastProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Copy DIWALI25' }));
  expect(writeText).toHaveBeenCalledWith('DIWALI25');
  expect(await screen.findByText('DIWALI25 was copied.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Copy DIWALI25' }));
  expect(await screen.findByText(/does not allow copying here/)).toBeInTheDocument();
});
