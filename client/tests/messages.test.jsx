import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, mockApi, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => {
  clerk.reset();
  clerk.state.signedIn = true;
});
afterEach(() => vi.restoreAllMocks());

const message = { id: 'q1', topic: 'cinema', text: 'Is there <b>parking</b>?', answer: null, answeredAt: null, createdAt: '2027-01-10T20:00:00Z' };

test('a customer writes about a booking, and a failure keeps the text', async () => {
  let sent = [];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? page(sent));
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(409, 'TOO_MANY_MESSAGES', 'Please wait for a reply first.'));
  open('/help?booking=ABCD2345');
  expect(await screen.findByText('You have not sent any messages yet.')).toBeInTheDocument();
  const field = screen.getByLabelText('Your message');
  expect(screen.getByLabelText('What is it about?')).toHaveDisplayValue('A booking');
  await userEvent.selectOptions(screen.getByLabelText('What is it about?'), 'A cinema or showtime');
  await userEvent.type(field, 'Where do I park?');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByText('Please wait for a reply first.')).toBeInTheDocument();
  expect(field).toHaveValue('Booking ABCD2345: Where do I park?');

  post.mockImplementation(async () => {
    sent = [message, { ...message, id: 'q0', text: 'Older', answer: 'Yes', answeredAt: '2027-01-11T20:00:00Z' }];
    return { data: message };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(post).toHaveBeenLastCalledWith('/messages', { topic: 'cinema', text: 'Booking ABCD2345: Where do I park?' });
  expect(await screen.findByText('Is there <b>parking</b>?')).toBeInTheDocument();
  expect(field).toHaveValue('');
  expect(screen.getByText('Answered on 12 January 2027')).toBeInTheDocument();
  expect(screen.getAllByText('Waiting for an answer')).toHaveLength(1);
});

test('staff see what is waiting and answer it', async () => {
  const from = { ...message, user: { name: 'Asha Rao', email: 'asha@example.com' } };
  let list = { ...page([from]), waiting: 1 };
  mockAdminApi(() => list);
  const put = vi.spyOn(api, 'put').mockImplementation(async () => {
    list = { ...page([{ ...from, answer: 'Yes, behind the cinema.' }]), waiting: 0 };
    return { data: list.items[0] };
  });
  open('/admin/messages');
  expect(await screen.findByText('1 waiting for an answer')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Answer Asha Rao' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Answer Asha Rao' }));
  await userEvent.type(dialog.getByLabelText('Answer'), 'Yes, behind the cinema.');
  await userEvent.click(dialog.getByRole('button', { name: 'Send answer' }));
  expect(put).toHaveBeenCalledWith('/admin/messages/q1/answer', { text: 'Yes, behind the cinema.' });
  expect(await screen.findByText('Every message is answered.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Answer Asha Rao' })).not.toBeInTheDocument();
});

test('staff narrow the messages to a topic', async () => {
  const get = mockAdminApi((url) => (url.searchParams.get('topic') === 'payment' ? { ...page([]), waiting: 1 } : { ...page([{ ...message, user: { name: 'Asha Rao', email: 'asha@example.com' } }]), waiting: 1 }));
  open('/admin/messages');
  // Once as a choice in the field and once on the message.
  await screen.findByText('Is there <b>parking</b>?');
  expect(screen.getAllByText('A cinema or showtime')).toHaveLength(2);
  await userEvent.selectOptions(screen.getByLabelText('About'), 'A payment or refund');
  expect(await screen.findByText('No message is about this.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/messages?topic=payment&page=1');
});

test('a message without an answer can be withdrawn', async () => {
  let sent = [message, { ...message, id: 'q0', text: 'Older', answer: 'Yes', answeredAt: '2027-01-11T20:00:00Z' }];
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? page(sent));
  const remove = vi.spyOn(api, 'delete').mockImplementation(async () => {
    sent = [sent[1]];
    return { data: { result: 'deleted' } };
  });
  open('/help');
  await userEvent.click(await screen.findByRole('button', { name: /^Withdraw/ }));
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw this message?' })).getByRole('button', { name: 'Withdraw message' }));
  expect(remove).toHaveBeenCalledWith('/messages/q1');
  expect(await screen.findByText('Your message was withdrawn.')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Withdraw/ })).not.toBeInTheDocument());
  expect(screen.getByText('Older')).toBeInTheDocument();
});

test('a search by staff keeps the topic', async () => {
  const get = mockAdminApi(() => ({ ...page([]), waiting: 0 }));
  const router = open('/admin/messages?topic=payment&page=2');
  await userEvent.type(await screen.findByLabelText('Message, answer, name or email'), 'refund{Enter}');
  expect(router.state.location.search).toBe('?topic=payment&q=refund');
  expect(await screen.findByText('No message matches this search.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/messages?topic=payment&q=refund&page=1');
});

test('the answer to a common question is added below what staff already wrote', async () => {
  const from = { ...message, user: { name: 'Asha Rao', email: 'asha@example.com' } };
  mockAdminApi((url) => (url.pathname === '/questions' ? { items: [{ id: 'c1', question: 'Where can I park?', answer: 'Behind the cinema.' }] } : { ...page([from]), waiting: 1 }));
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: from });
  open('/admin/messages');
  await userEvent.click(await screen.findByRole('button', { name: 'Answer Asha Rao' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Answer'), 'Hello Asha,');
  await userEvent.selectOptions(await dialog.findByLabelText('Insert the answer to a common question'), 'Where can I park?');
  await userEvent.click(dialog.getByRole('button', { name: 'Send answer' }));
  expect(put).toHaveBeenCalledWith('/admin/messages/q1/answer', { text: 'Hello Asha,\n\nBehind the cinema.' });
});

test('staff list only what waits for an answer, and see when nothing does', async () => {
  const get = mockAdminApi((url) => (url.pathname === '/questions' ? { items: [] } : { ...page([]), waiting: 0 }));
  const router = open('/admin/messages?topic=payment&page=2');
  await userEvent.click(await screen.findByLabelText('Only messages waiting for an answer'));
  expect(router.state.location.search).toBe('?topic=payment&state=waiting');
  expect(await screen.findByText('No such message is waiting for an answer.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/messages?topic=payment&state=waiting&page=1');
});

test('staff see how long a message has been waiting, but not on answered ones', async () => {
  const HOUR = 3_600_000;
  const ages = [0.5, 1, 23.9, 24, 80];
  const from = { ...message, user: { name: 'Asha Rao', email: 'asha@example.com' } };
  const waiting = ages.map((hours) => ({ ...from, id: `q${hours}`, createdAt: new Date(Date.now() - hours * HOUR - 1000).toISOString() }));
  mockAdminApi(() => ({ ...page([...waiting, { ...waiting[4], id: 'done', answer: 'Yes' }]), waiting: 5 }));
  open('/admin/messages');
  expect((await screen.findAllByText(/^Waiting for/)).map((line) => line.textContent)).toEqual(['less than an hour', '1 hour', '23 hours', '1 day', '3 days'].map((time) => `Waiting for ${time}`));
});

test('a customer reads how long an answer takes, but not before the first one', async () => {
  let answerSeconds = 3 * 3600 + 100;
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? { ...page([]), answerSeconds });
  open('/help');
  expect(await screen.findByText('An answer takes 3 hours on average.')).toBeInTheDocument();
  cleanup();
  answerSeconds = null;
  open('/help');
  await screen.findByText('You have not sent any messages yet.');
  expect(screen.queryByText(/^An answer takes/)).not.toBeInTheDocument();
});

test('staff see how many messages wait on each topic', async () => {
  mockAdminApi(() => ({ ...page([]), waiting: 3, waitingByTopic: { payment: 2, other: 1 } }));
  open('/admin/messages');
  await screen.findByRole('option', { name: 'A payment or refund (2 waiting)' });
  expect([...screen.getByLabelText('About').options].map((option) => option.text)).toEqual(['Anything', 'A booking', 'A payment or refund (2 waiting)', 'A cinema or showtime', 'Something else (1 waiting)']);
});

test('staff download the messages that match the choices', async () => {
  const get = mockAdminApi((url) => (url.pathname.endsWith('/export') ? 'Written at\r\n' : { ...page([]), waiting: 0 }));
  open('/admin/messages?topic=payment&state=waiting');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^messages-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFWritten at\r\n'));
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/messages/export?topic=payment&state=waiting');
});
test('a message that was not sent is still there later, only for the same booking and account', async () => {
  let id = 'u1';
  mockApi((url) => ({ '/me': { id, role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? page([]));
  vi.spyOn(api, 'post').mockResolvedValue({ data: message });
  const field = async (path) => {
    cleanup();
    open(path);
    return screen.findByLabelText('Your message');
  };
  await userEvent.type(await field('/help'), 'Is there parking?');
  expect(await field('/help?booking=ABCD2345')).toHaveValue('Booking ABCD2345: ');
  id = 'u2';
  expect(await field('/help')).toHaveValue('');
  id = 'u1';
  expect(await field('/help')).toHaveValue('Is there parking?');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  await waitFor(() => expect(screen.getByLabelText('Your message')).toHaveValue(''));
  expect(api.post).toHaveBeenCalledWith('/messages', { topic: 'other', text: 'Is there parking?' });
  expect(await field('/help')).toHaveValue('');
});
test('staff correct an answer that was sent', async () => {
  const item = { ...message, answer: 'Yes, behind the cinma.', answeredAt: '2027-01-11T20:00:00Z', user: { name: 'Asha Rao', email: 'asha@example.com' } };
  mockAdminApi(() => ({ ...page([item]), waiting: 0 }));
  const put = vi.spyOn(api, 'put');
  const patch = vi.spyOn(api, 'patch').mockRejectedValueOnce(httpError(500, 'X', 'Broken')).mockImplementation(async (path, { text }) => ({ data: { ...item, answer: (item.answer = text) } }));
  open('/admin/messages');
  await userEvent.click(await screen.findByRole('button', { name: /^Correct answer to Asha Rao/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Correct the answer to Asha Rao' }));
  const field = dialog.getByLabelText('Answer');
  expect(field).toHaveValue('Yes, behind the cinma.');
  await userEvent.clear(field);
  await userEvent.type(field, 'Yes, behind the cinema.');
  await userEvent.click(dialog.getByRole('button', { name: 'Save correction' }));
  expect(await dialog.findByText('Broken')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Save correction' }));
  expect(patch).toHaveBeenLastCalledWith('/admin/messages/q1/answer', { text: 'Yes, behind the cinema.' });
  expect(await screen.findByText('The answer was corrected.')).toBeInTheDocument();
  expect(await screen.findByText('Yes, behind the cinema.')).toBeInTheDocument();
  expect(put).not.toHaveBeenCalled();
});
test('the name on a message leads staff to the customer', async () => {
  const from = { ...message, user: { id: 'u7', name: 'Asha Rao', email: 'asha@example.com' } };
  mockAdminApi(() => ({ ...page([from, { ...from, id: 'q2', answer: 'Yes', answeredAt: '2027-01-11T20:00:00Z' }]), waiting: 1 }));
  open('/admin/messages');
  const links = await screen.findAllByRole('link', { name: 'Asha Rao' });
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/admin/users/u7', '/admin/users/u7']);
});

test('an answered message becomes a common question once staff save it, and leaving the form forgets it', async () => {
  const answered = { ...message, id: 'q2', text: `Is there\n${'very '.repeat(50)}`, answer: 'Yes, behind the cinema.', user: { id: 'u1', name: 'Asha Rao', email: 'asha@example.com' } };
  mockAdminApi((url) => (url.pathname === '/questions' ? { items: [] } : { ...page([answered, { ...answered, id: 'q3', answer: null }]), waiting: 1 }));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
  const router = open('/admin/messages');
  const link = await screen.findByRole('link', { name: /^Make a common question of/ });
  await userEvent.click(link);
  const dialog = within(await screen.findByRole('dialog', { name: 'Add question' }));
  expect(dialog.getByText(/Take out names/)).toBeInTheDocument();
  expect(dialog.getByLabelText('Question').value).toMatch(/^Is there very very/);
  expect(dialog.getByLabelText('Question').value.length).toBeLessThanOrEqual(200);
  expect(post).not.toHaveBeenCalled();
  await userEvent.clear(dialog.getByLabelText('Question'));
  await userEvent.type(dialog.getByLabelText('Question'), 'Is there parking?');
  await userEvent.click(dialog.getByRole('button', { name: 'Save question' }));
  expect(post).toHaveBeenCalledWith('/admin/questions', { question: 'Is there parking?', answer: 'Yes, behind the cinema.' });
  expect(await screen.findByText('The question was saved.')).toBeInTheDocument();
  expect(router.state.location.state).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Add question' }));
  expect(screen.getByLabelText('Answer')).toHaveValue('');
  expect(screen.queryByText(/Take out names/)).not.toBeInTheDocument();
});

test('a follow-up question names the answered message, and what was typed for another question is kept', async () => {
  const answered = { ...message, text: 'Is there parking?', answer: 'Yes', answeredAt: '2027-01-11T20:00:00Z' };
  mockApi((url) => ({ '/me': { id: 'u1', role: 'user' }, '/questions': { items: [] } })[url.pathname] ?? page([answered, { ...message, id: 'q5', text: 'Still open' }]));
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: message });
  open('/help');
  await userEvent.type(await screen.findByLabelText('Your message'), 'Half a thought');
  await userEvent.click(await screen.findByRole('button', { name: /^Ask more/ }));
  const field = screen.getByLabelText('Your message');
  expect(field).toHaveFocus();
  await userEvent.keyboard('For a bus too?');
  expect(field).toHaveValue('About my message of 11 January 2027: For a bus too?');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(post).toHaveBeenCalledWith('/messages', { topic: 'cinema', text: 'About my message of 11 January 2027: For a bus too?' });
  expect(await screen.findByText('Your message was sent.')).toBeInTheDocument();
  expect(screen.getByLabelText('Your message')).toHaveValue('Half a thought');
});
