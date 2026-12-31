import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/lib/api.js';
import { saveFile } from '../src/lib/download.js';
import { clerk } from './clerk-mock.jsx';
import { httpError, mockAdminApi, mockApi, movie, open, page } from './helpers.jsx';

vi.mock('@clerk/react', () => import('./clerk-mock.jsx'));
vi.mock('../src/lib/download.js', () => ({ saveFile: vi.fn() }));
beforeEach(() => clerk.reset());
afterEach(() => vi.restoreAllMocks());

const review = { id: 'r1', rating: 4, text: 'Lovely <b>film</b>', author: 'Asha', createdAt: '2027-01-10T20:00:00Z', helpful: 0 };

function setUp({ role, own, items = [review], path = '/movies/m1' } = {}) {
  clerk.state.signedIn = Boolean(role);
  const server = { own: { review: null, canReview: true, voted: [], ...own }, items };
  server.get = mockApi((url) => {
    if (url.pathname === '/me') return { id: 'u1', role };
    if (/\/(shows|similar)$/.test(url.pathname)) return { items: [] };
    if (url.pathname.endsWith('/review')) return server.own;
    if (url.pathname.endsWith('/reviews')) return { items: server.items, page: 1, pages: 1, total: server.items.length, average: server.items.length ? 4 : null, stars: [0, 0, 0, server.items.length, 0] };
    return movie;
  });
  open(path);
  return server;
}

test('visitors read reviews as plain text and are not asked for their own', async () => {
  const { get } = setUp();
  expect(await screen.findByText('Lovely <b>film</b>')).toBeInTheDocument();
  expect(screen.getByText('4.0 out of 5 from 1 review')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Reviews by stars' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['5 stars0', '4 stars1', '3 stars0', '2 stars0', '1 star0']);
  expect(screen.queryByRole('button', { name: 'Save review' })).not.toBeInTheDocument();
  expect(get.mock.calls.some(([url]) => url.endsWith('/review'))).toBe(false);
});

test('a viewer can write a review, and a failure keeps the text', async () => {
  const server = setUp({ role: 'user', items: [] });
  const put = vi.spyOn(api, 'put').mockRejectedValueOnce(httpError(500, 'X', 'Broken'));
  await userEvent.click(await screen.findByRole('radio', { name: '5 stars' }));
  await userEvent.type(screen.getByLabelText('Your review'), 'Great');
  await userEvent.click(screen.getByLabelText('My review gives away the story'));
  await userEvent.click(screen.getByRole('button', { name: 'Save review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  expect(screen.getByLabelText('Your review')).toHaveValue('Great');

  put.mockImplementation(async () => {
    server.items = [{ ...review, text: 'Great' }];
    server.own = { canReview: true, voted: [], review: { id: 'r1', rating: 5, text: 'Great', spoiler: true } };
    return { data: server.own };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Save review' }));
  expect(put).toHaveBeenLastCalledWith('/movies/m1/review', { rating: 5, text: 'Great', spoiler: true });
  expect(await screen.findByText('Your review was saved.')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Delete review' })).toBeInTheDocument();
});

test('someone who has not seen the film is told when they can review it', async () => {
  setUp({ role: 'user', own: { review: null, canReview: false } });
  expect(await screen.findByText(/after watching it with a ticket/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
});

test('administrators can remove a review after confirming', async () => {
  const server = setUp({ role: 'admin', own: { review: null, canReview: false } });
  const remove = vi.spyOn(api, 'delete').mockImplementation(async () => {
    server.items = [];
    return { data: { result: 'deleted' } };
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Remove the review by Asha' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove review' }));
  expect(remove).toHaveBeenCalledWith('/admin/reviews/r1');
  expect(await screen.findByText('Nobody has reviewed this film yet.')).toBeInTheDocument();
});

test('the link in the email leads to the reviews', async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  setUp({ items: [], path: '/movies/m1#reviews' });
  await screen.findByText('Nobody has reviewed this film yet.');
  expect(scroll.mock.contexts.at(-1)).toBe(screen.getByRole('heading', { name: 'Reviews' }));
  expect(new URL(screen.getByRole('link', { name: 'Sign in to rate it' }).href).searchParams.get('redirect_url')).toBe(`${window.location.origin}/movies/m1#reviews`);
  delete Element.prototype.scrollIntoView;
});

test('reviews are sorted from the first page, and the field stays while they load', async () => {
  const { get } = setUp({ items: [review, { ...review, id: 'r2', author: 'Ravi' }] });
  const field = await screen.findByLabelText('Sort reviews');
  let answer;
  get.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  await userEvent.selectOptions(field, 'Lowest rating first');
  expect(get.mock.lastCall[0]).toBe('/movies/m1/reviews?sort=lowest&page=1');
  expect(field).toBeInTheDocument();
  expect(screen.queryByText('Ravi')).not.toBeInTheDocument();
  await act(async () => answer({ data: { items: [{ ...review, author: 'Meera' }], page: 1, pages: 1, total: 2, average: 4, stars: [0, 0, 0, 2, 0] } }));
  expect(screen.getByText('Meera')).toBeInTheDocument();
});

test('one review alone is not sorted', async () => {
  setUp();
  await screen.findByText('Asha');
  expect(screen.queryByLabelText('Sort reviews')).not.toBeInTheDocument();
});

test('a customer reports a review with a reason, and a refusal is explained', async () => {
  setUp({ role: 'user' });
  const post = vi.spyOn(api, 'post').mockRejectedValueOnce(httpError(409, 'OWN_REVIEW', 'This is your own review.'));
  await userEvent.click(await screen.findByRole('button', { name: 'Report the review by Asha' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Report the review by Asha' }));
  await userEvent.selectOptions(dialog.getByLabelText('What is wrong with it?'), 'Gives away the story');
  await userEvent.click(dialog.getByRole('button', { name: 'Send report' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('This is your own review.');
  post.mockResolvedValue({ data: { result: 'reported' } });
  await userEvent.click(dialog.getByRole('button', { name: 'Send report' }));
  expect(post).toHaveBeenLastCalledWith('/reviews/r1/report', { reason: 'spoiler' });
  expect(await screen.findByText('Thank you. Our staff will look at this review.')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('visitors cannot report', async () => {
  setUp();
  await screen.findByText('Asha');
  expect(screen.queryByRole('button', { name: /^Report/ })).not.toBeInTheDocument();
});

test('staff see why a review was reported, and keep or remove it', async () => {
  clerk.state.signedIn = true;
  const one = { ...review, movie: { id: 'm1', title: 'Night Train' }, user: { id: 'u2', name: 'Asha Rao' }, reasons: ['offensive', 'offensive', 'spam'] };
  let items = [one, { ...one, id: 'r2', user: { id: 'u3', name: 'Ravi' }, reasons: ['other'] }];
  mockAdminApi(() => page(items));
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    items = items.slice(1);
    return { data: { result: 'kept' } };
  });
  const remove = vi.spyOn(api, 'delete').mockImplementation(async () => {
    items = [];
    return { data: { result: 'deleted' } };
  });
  open('/admin/reviews');
  expect(await screen.findByText('3 reports: Offensive or hateful (2), Advertising or spam')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Asha Rao' })).toHaveAttribute('href', '/admin/users/u2');
  await userEvent.click(screen.getByRole('button', { name: 'Keep the review by Asha Rao' }));
  expect(post).toHaveBeenCalledWith('/admin/reviews/r1/keep');
  await userEvent.click(await screen.findByRole('button', { name: 'Remove the review by Ravi' }));
  expect(remove).not.toHaveBeenCalled();
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove review' }));
  expect(remove).toHaveBeenCalledWith('/admin/reviews/r2');
  expect(await screen.findByText('There are no reported reviews.')).toBeInTheDocument();
});

test('a customer marks a review as helpful and takes it back', async () => {
  setUp({ role: 'user', own: { review: { id: 'r2', rating: 4, text: '' } }, items: [{ ...review, helpful: 2 }, { ...review, id: 'r2', author: 'Ravi', helpful: 1 }] });
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { helpful: 3, voted: true } });
  const remove = vi.spyOn(api, 'delete').mockRejectedValueOnce(httpError(500, 'X', 'Broken')).mockResolvedValue({ data: { helpful: 2, voted: false } });
  const button = await screen.findByRole('button', { name: 'Helpful (2) for the review by Asha' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(button);
  expect(put).toHaveBeenCalledWith('/reviews/r1/helpful');
  expect(button).toHaveAccessibleName('Helpful (3) for the review by Asha');
  expect(button).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  expect(button).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(button);
  expect(remove).toHaveBeenCalledWith('/reviews/r1/helpful');
  expect(button).toHaveAttribute('aria-pressed', 'false');

  // Nobody judges their own review.
  expect(screen.queryByRole('button', { name: /by Ravi/ })).not.toBeInTheDocument();
  expect(screen.getByText('1 person found this helpful')).toBeInTheDocument();
});

test('visitors see how many people found a review helpful, but cannot vote', async () => {
  setUp({ items: [{ ...review, helpful: 2 }] });
  expect(await screen.findByText('2 people found this helpful')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Helpful/ })).not.toBeInTheDocument();
});

test('earlier votes are shown as given', async () => {
  setUp({ role: 'admin', own: { voted: ['r1'] }, items: [{ ...review, helpful: 1 }] });
  expect(await screen.findByRole('button', { name: 'Helpful (1) for the review by Asha' })).toHaveAttribute('aria-pressed', 'true');
});

test('an administrator replies, and everyone reads the reply', async () => {
  const server = setUp({ role: 'admin' });
  const put = vi.spyOn(api, 'put').mockImplementation(async (path, { text }) => {
    server.items = [{ ...review, reply: text || null }];
    return { data: { id: 'r1', reply: text || null } };
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Reply to the review by Asha' }));
  await userEvent.type(screen.getByLabelText('Reply'), 'Thank <b>you</b>');
  await userEvent.click(screen.getByRole('button', { name: 'Save reply' }));
  expect(put).toHaveBeenCalledWith('/admin/reviews/r1/reply', { text: 'Thank <b>you</b>' });
  expect(await screen.findByText('Reply from the cinema')).toBeInTheDocument();
  expect(screen.getByText('Thank <b>you</b>')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Change reply to the review by Asha' }));
  await userEvent.clear(screen.getByLabelText('Reply'));
  await userEvent.click(screen.getByRole('button', { name: 'Save reply' }));
  expect(await screen.findByText('The reply was removed.')).toBeInTheDocument();
  expect(screen.queryByText('Reply from the cinema')).not.toBeInTheDocument();
});

test('customers cannot reply', async () => {
  setUp({ role: 'user', items: [{ ...review, reply: 'Thank you' }] });
  expect(await screen.findByText('Thank you')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /reply/i })).not.toBeInTheDocument();
});

test('a review that gives away the story stays closed, with its reply, until the reader opens it', async () => {
  setUp({ items: [{ ...review, spoiler: true, reply: 'It does stop' }, { ...review, id: 'r2', author: 'Ravi', text: '', spoiler: true }] });
  const text = await screen.findByText('Lovely <b>film</b>');
  expect(text).not.toBeVisible();
  expect(screen.getByText('It does stop')).not.toBeVisible();
  // Stars without a text give nothing away.
  await userEvent.click(screen.getByText(/^Gives away the story/));
  expect(text).toBeVisible();
});

test('reviews are narrowed to a number of stars, and none is explained', async () => {
  const { get } = setUp({ items: [review, { ...review, id: 'r2', author: 'Ravi' }] });
  const field = await screen.findByLabelText('Reviews with');
  get.mockImplementationOnce(async () => ({ data: { items: [], page: 1, pages: 0, total: 2, average: 4, stars: [0, 0, 0, 2, 0] } }));
  await userEvent.selectOptions(field, '1 star (0)');
  expect(get.mock.lastCall[0]).toBe('/movies/m1/reviews?sort=newest&rating=1&page=1');
  expect(await screen.findByText('No review has this number of stars.')).toBeInTheDocument();
  await userEvent.selectOptions(field, '4 stars (2)');
  expect(await screen.findByText('Ravi')).toBeInTheDocument();
});

test('staff list reviews without a reply and answer one', async () => {
  clerk.state.signedIn = true;
  const one = { ...review, reply: null, movie: { id: 'm1', title: 'Night Train' }, user: { id: 'u2', name: 'Asha Rao' }, reasons: [] };
  let items = [one];
  const get = mockAdminApi((url) => page(url.searchParams.get('show') === 'unanswered' ? items : []));
  const put = vi.spyOn(api, 'put').mockImplementation(async () => {
    items = [];
    return { data: { id: one.id, reply: 'Thank you' } };
  });
  open('/admin/reviews');
  await userEvent.selectOptions(await screen.findByLabelText('Show'), 'Without a reply');
  await userEvent.click(await screen.findByRole('button', { name: 'Reply to the review by Asha Rao' }));
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reviews?show=unanswered&page=1');
  expect(screen.queryByRole('button', { name: /^Keep/ })).not.toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'Reply to the review by Asha Rao' }));
  await userEvent.type(dialog.getByLabelText('Reply'), 'Thank you');
  await userEvent.click(dialog.getByRole('button', { name: 'Save reply' }));
  expect(put).toHaveBeenCalledWith('/admin/reviews/r1/reply', { text: 'Thank you' });
  expect(await screen.findByText('Every review with a text has a reply.')).toBeInTheDocument();
});

test('a search by staff stays in the chosen list', async () => {
  clerk.state.signedIn = true;
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/reviews?show=all&page=2');
  await userEvent.type(await screen.findByLabelText('Film, customer or text'), 'night{Enter}');
  expect(router.state.location.search).toBe('?show=all&q=night');
  expect(await screen.findByText('No review in this list matches the search.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reviews?show=all&q=night&page=1');
});

test('staff choose a number of stars within a list, and none is explained', async () => {
  clerk.state.signedIn = true;
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/reviews?show=unanswered&page=2');
  await userEvent.selectOptions(await screen.findByLabelText('Stars'), '1 star');
  expect(router.state.location.search).toBe('?show=unanswered&rating=1');
  expect(await screen.findByText('No review in this list has this number of stars.')).toBeInTheDocument();
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reviews?show=unanswered&rating=1&page=1');
});

test('staff sort a list of reviews, and the first order says what it is', async () => {
  clerk.state.signedIn = true;
  const get = mockAdminApi(() => page([]));
  const router = open('/admin/reviews');
  const first = async () => (await screen.findByLabelText('Sort by')).options[0].text;
  expect(await first()).toBe('Most reported first');
  await userEvent.selectOptions(screen.getByLabelText('Show'), 'All reviews');
  expect(await first()).toBe('Newest first');
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Fewest stars first');
  expect(router.state.location.search).toBe('?show=all&sort=lowest');
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reviews?show=all&sort=lowest&page=1');
});

test('a long review stays short until it is opened, and a short one has no button', async () => {
  const long = 'A quiet film about a long night. '.repeat(20);
  setUp({ items: [review, { ...review, id: 'r2', author: 'Ravi', text: long }, { ...review, id: 'r3', author: 'Meera', text: long, spoiler: true }] });
  const button = await screen.findByRole('button', { name: 'Read all of the review by Ravi' });
  expect(screen.getAllByRole('button', { name: /^Read all/ })).toEqual([button]);
  const text = button.previousElementSibling;
  expect(text).toHaveClass('line-clamp-4');
  await userEvent.click(button);
  expect(button).toHaveAccessibleName('Show less of the review by Ravi');
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(text).not.toHaveClass('line-clamp-4');
});

test('the page says when the customer last saw the film', async () => {
  setUp({ role: 'user', own: { lastSeen: '2026-12-11T19:00:00Z' } });
  // Past midnight in India.
  expect(await screen.findByText('You last saw this film on 12 December 2026.')).toBeInTheDocument();
});

test('the share of good reviews is shown once there are enough of them', async () => {
  let stars = [1, 0, 1, 1, 4];
  const answer = (url) => {
    if (/\/(shows|similar)$/.test(url.pathname)) return { items: [] };
    return url.pathname.endsWith('/reviews') ? { items: [review], page: 1, pages: 1, total: stars.reduce((sum, number) => sum + number), average: 4, stars } : movie;
  };
  mockApi(answer);
  open('/movies/m1');
  expect(await screen.findByText('71% gave 4 or 5 stars')).toBeInTheDocument();
  cleanup();
  stars = [0, 0, 0, 0, 4];
  open('/movies/m1');
  await screen.findByText('4.0 out of 5 from 4 reviews');
  expect(screen.queryByText(/gave 4 or 5 stars/)).not.toBeInTheDocument();
});

test('stars without a text can be left out, together with a number of stars', async () => {
  const { get } = setUp({ items: [review, { ...review, id: 'r2', author: 'Ravi', text: '' }] });
  await screen.findByText('Ravi');
  // Nothing is offered when it is not known, or not true, that some have no text.
  expect(screen.queryByLabelText('Only reviews with a text')).not.toBeInTheDocument();
  cleanup();
  const answer = { items: [review], page: 1, pages: 1, total: 2, average: 4, stars: [0, 0, 0, 2, 0], written: 1 };
  const respond = get.getMockImplementation();
  get.mockImplementation(async (url, options) => (url.includes('/reviews?') ? { data: url.includes('rating=1') ? { ...answer, items: [], pages: 0 } : answer } : respond(url, options)));
  open('/movies/m1');
  const field = await screen.findByLabelText('Only reviews with a text');
  await userEvent.click(field);
  expect(get.mock.lastCall[0]).toBe('/movies/m1/reviews?sort=newest&text=true&page=1');
  await userEvent.selectOptions(screen.getByLabelText('Reviews with'), '1 star (0)');
  expect(get.mock.lastCall[0]).toBe('/movies/m1/reviews?sort=newest&rating=1&text=true&page=1');
  expect(await screen.findByText('No review has this number of stars and a text.')).toBeInTheDocument();
  await userEvent.click(field);
  expect(await screen.findByText('No review has this number of stars.')).toBeInTheDocument();
});

test('staff download the reviews that match the choices', async () => {
  clerk.state.signedIn = true;
  const get = mockAdminApi((url) => (url.pathname.endsWith('/export') ? 'Written at\r\n' : page([])));
  open('/admin/reviews?show=all&rating=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Download as spreadsheet' }));
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledWith(expect.stringMatching(/^reviews-\d{4}-\d\d-\d\d\.csv$/), 'text/csv', '\uFEFFWritten at\r\n'));
  expect(get.mock.calls.map(([url]) => url)).toContain('/admin/reviews/export?show=all&rating=2');
});

test('reviews are searched, also with a number of stars, and none found is explained', async () => {
  const totals = { page: 1, total: 2, average: 4, stars: [0, 0, 0, 2, 0], written: 2 };
  const get = mockApi((url) => {
    if (/\/(shows|similar)$/.test(url.pathname)) return { items: [] };
    if (!url.pathname.endsWith('/reviews')) return movie;
    return url.searchParams.get('q') === 'nothing' ? { ...totals, items: [], pages: 0 } : { ...totals, items: [review], pages: 1 };
  });
  open('/movies/m1');
  const field = await screen.findByLabelText('Word in a review');
  await userEvent.type(field, 'lovely{Enter}');
  await screen.findByText('Lovely <b>film</b>');
  expect(get.mock.lastCall[0]).toBe('/movies/m1/reviews?sort=newest&q=lovely&page=1');
  await userEvent.clear(screen.getByLabelText('Word in a review'));
  await userEvent.type(screen.getByLabelText('Word in a review'), 'nothing{Enter}');
  expect(await screen.findByText('No review has this in its text.')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Reviews with'), '4');
  expect(await screen.findByText('No review with this number of stars has this in its text.')).toBeInTheDocument();
});
test('a review that was not saved is still there later, and says so', async () => {
  let server;
  let text = 'Good';
  const field = async () => {
    cleanup();
    server = setUp({ role: 'user', own: { review: { ...review, text } } });
    return screen.findByLabelText('Your review');
  };
  const typed = await field();
  await userEvent.type(typed, ', and quiet');
  expect(screen.queryByText(/not saved yet/)).not.toBeInTheDocument();
  expect(await field()).toHaveValue('Good, and quiet');
  expect(screen.getByText('This is what you typed before. It is not saved yet.')).toBeInTheDocument();
  const put = vi.spyOn(api, 'put').mockImplementation(async () => {
    server.own.review = { ...review, text: 'Good, and quiet' };
    return { data: server.own };
  });
  await userEvent.click(screen.getByRole('button', { name: 'Save review' }));
  expect(put).toHaveBeenCalledWith('/movies/m1/review', { rating: 4, text: 'Good, and quiet', spoiler: false });
  await screen.findByText('Your review was saved.');
  await vi.waitFor(() => expect(screen.getByLabelText('Your review')).toHaveValue('Good, and quiet'));
  expect(screen.queryByText(/not saved yet/)).not.toBeInTheDocument();
  text = 'Changed elsewhere';
  expect(await field()).toHaveValue('Changed elsewhere');
});
