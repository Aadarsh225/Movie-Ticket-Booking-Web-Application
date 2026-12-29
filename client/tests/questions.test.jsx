import { screen, within } from '@testing-library/react';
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
