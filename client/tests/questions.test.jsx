import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, mockApi, open } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const parking = { id: 'q1', question: 'Is there parking?', answer: 'Yes, <b>behind</b> the cinema.' };

test('a visitor reads the questions without signing in, and can sign in to write', async () => {
  const get = mockApi(() => ({ items: [parking] }));
  open('/help?booking=ABCD2345');
  expect(await screen.findByText('Is there parking?')).toBeInTheDocument();
  expect(screen.getByText('Yes, <b>behind</b> the cinema.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Your message')).not.toBeInTheDocument();
  const { searchParams } = new URL(screen.getByRole('link', { name: 'Sign in to write to us' }).href);
  expect(searchParams.get('redirect_url')).toBe(`${window.location.origin}/help?booking=ABCD2345`);
  expect(get.mock.calls.some(([url]) => url.startsWith('/messages'))).toBe(false);
});

test('without questions the heading is left out, and a failure can be retried', async () => {
  let answer = () => {
    throw httpError(500, 'ERROR', 'Something went wrong.');
  };
  mockApi(() => answer());
  open('/help');
  expect(await screen.findByText('Something went wrong.')).toBeInTheDocument();
  answer = () => ({ items: [] });
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await vi.waitFor(() => expect(screen.queryByRole('heading', { name: 'Common questions' })).not.toBeInTheDocument());
  expect(screen.getByRole('link', { name: 'Sign in to write to us' })).toBeInTheDocument();
});

test('staff add, change and delete questions', async () => {
  clerk.state.signedIn = true;
  let items = [];
  mockAdminApi(() => ({ items }));
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    items = [parking];
    return { data: parking };
  });
  const patch = vi.spyOn(api, 'patch').mockRejectedValue(httpError(404, 'QUESTION_NOT_FOUND', 'This question does not exist.'));
  const remove = vi.spyOn(api, 'delete').mockImplementation(async () => {
    items = [];
    return { data: { result: 'deleted' } };
  });
  open('/admin/questions');
  expect(await screen.findByText('There are no common questions yet.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add question' }));
  await userEvent.type(screen.getByLabelText('Question'), 'Is there parking?');
  await userEvent.type(screen.getByLabelText('Answer'), 'Yes');
  await userEvent.click(screen.getByRole('button', { name: 'Save question' }));
  expect(post).toHaveBeenCalledWith('/admin/questions', { question: 'Is there parking?', answer: 'Yes' });

  await userEvent.click(await screen.findByRole('button', { name: 'Edit: Is there parking?' }));
  expect(screen.getByLabelText('Answer')).toHaveValue(parking.answer);
  await userEvent.click(screen.getByRole('button', { name: 'Save question' }));
  expect(patch).toHaveBeenCalledWith('/admin/questions/q1', { question: parking.question, answer: parking.answer });
  expect(await screen.findByRole('alert')).toHaveTextContent('This question does not exist.');
  await userEvent.keyboard('{Escape}');

  await userEvent.click(screen.getByRole('button', { name: 'Delete: Is there parking?' }));
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Delete this question?' })).getByRole('button', { name: 'Delete question' }));
  expect(remove).toHaveBeenCalledWith('/admin/questions/q1');
  expect(await screen.findByText('There are no common questions yet.')).toBeInTheDocument();
});

test('a visitor searches questions and answers by all words', async () => {
  mockApi(() => ({ items: [parking, { id: 'q2', question: 'Can I bring food?', answer: 'Buy it at the CINEMA.' }] }));
  open('/help');
  const field = await screen.findByLabelText('Search these questions');
  await userEvent.type(field, ' cinema ');
  expect(screen.getByText('2 of 2 questions')).toBeInTheDocument();
  await userEvent.type(field, 'park');
  expect(screen.getByText('1 of 2 questions')).toBeInTheDocument();
  expect(screen.getByText('Is there parking?')).toBeInTheDocument();
  expect(screen.queryByText('Can I bring food?')).not.toBeInTheDocument();
  await userEvent.type(field, 'xyz');
  expect(screen.getByText('No common question matches. Ask us below.')).toBeInTheDocument();
  await userEvent.clear(field);
  expect(screen.getByText('Can I bring food?')).toBeInTheDocument();
});

test('staff move a question, and the button keeps the focus', async () => {
  clerk.state.signedIn = true;
  const all = ['One', 'Two', 'Three'].map((question, index) => ({ id: `q${index + 1}`, question, answer: 'Yes' }));
  mockAdminApi(() => ({ items: all }));
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(409, 'QUESTIONS_CHANGED', 'Load the page again.'));
  open('/admin/questions');
  const shown = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  await userEvent.click(await screen.findByRole('button', { name: 'Move up: Three' }));
  expect(await screen.findByText('Load the page again.')).toBeInTheDocument();
  expect(shown()).toEqual(['One', 'Two', 'Three']);
  put.mockImplementation(async (url, { ids }) => ({ data: { items: ids.map((id) => all.find((item) => item.id === id)) } }));
  await userEvent.click(screen.getByRole('button', { name: 'Move up: Three' }));
  expect(await screen.findByText('The question is now number 2 of 3.')).toBeInTheDocument();
  expect(put).toHaveBeenLastCalledWith('/admin/questions/order', { ids: ['q1', 'q3', 'q2'] });
  expect(shown()).toEqual(['One', 'Three', 'Two']);
  expect(screen.getByRole('button', { name: 'Move up: Three' })).toHaveFocus();
  await userEvent.click(screen.getByRole('button', { name: 'Move down: One' }));
  await vi.waitFor(() => expect(shown()).toEqual(['Three', 'One', 'Two']));
  // The first one cannot go up.
  await userEvent.click(screen.getByRole('button', { name: 'Move up: Three' }));
  expect(put).toHaveBeenCalledTimes(3);
  expect(screen.getByRole('button', { name: 'Move up: Three' })).toHaveAttribute('aria-disabled', 'true');
});

test('a shared link opens its question and brings it into view, and an unknown one changes nothing', async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const share = vi.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  mockApi(() => ({ items: [parking, { id: 'q2', question: 'Can I bring food?', answer: 'No.' }] }));
  const router = open('/help#question-q2');
  const item = (question) => screen.getByText(question).closest('details');
  await screen.findByText('Can I bring food?');
  expect([item('Is there parking?').open, item('Can I bring food?').open]).toEqual([false, true]);
  // The page scrolls just after the questions appear.
  await vi.waitFor(() => expect(scroll.mock.contexts.at(-1)).toHaveAttribute('id', 'question-q2'));
  await userEvent.click(within(item('Can I bring food?')).getByRole('button', { name: 'Share this answer' }));
  expect(share).toHaveBeenCalledWith({ title: 'Can I bring food?', url: `${window.location.origin}/help#question-q2` });
  delete navigator.share;

  scroll.mockClear();
  await act(() => router.navigate('/help#question-gone'));
  expect(screen.getByText('Is there parking?')).toBeInTheDocument();
  expect(scroll).not.toHaveBeenCalled();
});
test('staff search the questions, and can only move them while all are listed', async () => {
  clerk.state.signedIn = true;
  mockAdminApi(() => ({ items: [parking, { id: 'q2', question: 'Can I bring food?', answer: 'Buy it at the cinema.' }, { id: 'q3', question: 'When do doors open?', answer: 'Early.' }] }));
  open('/admin/questions');
  const field = await screen.findByLabelText('Search these questions');
  const shown = () => screen.queryAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
  expect(screen.getAllByRole('button', { name: /^Move/ })).toHaveLength(6);
  await userEvent.type(field, ' CINEMA  the ');
  expect(shown()).toEqual(['Is there parking?', 'Can I bring food?']);
  expect(screen.getByText('2 of 3 questions. Clear the search to move them.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Move/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit: Can I bring food?' })).toBeInTheDocument();
  await userEvent.type(field, 'xyz');
  expect(shown()).toEqual([]);
  expect(screen.getByText('No common question matches.')).toBeInTheDocument();
  await userEvent.clear(field);
  expect(screen.getAllByRole('button', { name: /^Move/ })).toHaveLength(6);
});
