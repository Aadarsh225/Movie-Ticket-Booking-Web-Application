import { addActivity, nameOf } from '../services/admin/activity.js';

const ID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
// Things that are still needed elsewhere are archived instead of deleted.
const removal = (thing, archived) => (answer) => `${answer.result === 'deleted' ? 'Deleted' : archived} a ${thing}`;

export const actions = {
  'POST /movies': 'Added a movie',
  'PATCH /movies/:id': 'Changed a movie',
  'DELETE /movies/:id': removal('movie', 'Hid'),
  'POST /tmdb': 'Imported a movie',
  'POST /cinemas': 'Added a cinema',
  'PATCH /cinemas/:id': 'Changed a cinema',
  'DELETE /cinemas/:id': removal('cinema', 'Closed'),
  'POST /screens': 'Added a screen',
  'PATCH /screens/:id': 'Changed a screen',
  'PUT /screens/:id/layout': 'Changed the seats of a screen',
  'PUT /screens/:id/out-of-order': 'Changed which seats are out of order',
  'PUT /screens/:id/wheelchair': 'Changed the wheelchair spaces of a screen',
  'DELETE /screens/:id': removal('screen', 'Closed'),
  'POST /shows': 'Added a showtime',
  'POST /shows/repeat': 'Repeated showtimes',
  'POST /shows/prices': 'Changed the prices of showtimes',
  'PATCH /shows/:id': 'Changed a showtime',
  'POST /shows/:id/cancel': 'Cancelled a showtime',
  'POST /shows/cancel-day': 'Cancelled a day of showtimes',
  'DELETE /shows/:id': 'Deleted a showtime',
  'POST /bookings/:id/cancel': 'Cancelled a booking',
  'POST /bookings/:id/check-in': 'Checked a ticket in',
  'POST /bookings/:id/undo-check-in': 'Undid a check-in',
  'POST /bookings/:id/give-snacks': 'Handed over snacks',
  'POST /snacks': 'Added a snack',
  'PATCH /snacks/:id': 'Changed a snack',
  'DELETE /snacks/:id': 'Deleted a snack',
  'POST /promos': 'Added a promo code',
  'PATCH /promos/:id': 'Changed a promo code',
  'DELETE /promos/:id': 'Deleted a promo code',
  'PATCH /users/:id': (answer) => (answer.role === 'admin' ? 'Made someone an administrator' : 'Took away administrator rights'),
  'PUT /users/:id/blocked': (answer) => (answer.blockedAt ? 'Blocked a customer' : 'Unblocked a customer'),
  'PUT /users/:id/note': (answer) => (answer.staffNote ? 'Changed the note about a customer' : 'Removed the note about a customer'),
  'PUT /messages/:id/answer': 'Answered a message',
  'PATCH /messages/:id/answer': 'Corrected an answer to a message',
  'POST /questions': 'Added a common question',
  'PUT /questions/order': 'Changed the order of the common questions',
  'PATCH /questions/:id': 'Changed a common question',
  'DELETE /questions/:id': 'Deleted a common question',
  'PUT /notice': (answer) => (answer.text ? 'Changed the announcement' : 'Removed the announcement'),
  'POST /reviews/:id/keep': 'Kept a reported review',
  'PUT /reviews/:id/reply': (answer) => (answer.reply ? 'Replied to a review' : 'Removed the reply to a review'),
  'DELETE /reviews/:id': 'Removed a review',
};

// For changes that are not about one thing with an id.
const subjects = {
  'POST /shows/repeat': (answer, body) => `${body.date}, ${answer.added} added`,
  'POST /shows/prices': (answer, body) => `${body.from} to ${body.to}, ${body.percent > 0 ? '+' : ''}${body.percent}%, ${answer.changed} changed`,
  'POST /shows/cancel-day': (answer, body) => `${answer.cinema}, ${body.date}, ${answer.cancelled} cancelled`,
  'PUT /notice': (answer) => answer.text || null,
};

// Records every change that an administrator makes, whichever route makes it. Use after requireAdmin.
// shortcut: a change is not listed if the server stops between saving it and this; write both in one transaction if the list ever has to be proof.
export function recordActivity({ db }) {
  return async (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const { method, path } = req;
    const route = `${method} ${path.toLowerCase().replace(ID, ':id').replace(/\/$/, '')}`;
    const area = route.split('/')[1];
    const id = path.match(ID)?.[0];
    // Asked before the change, because afterwards it may be deleted.
    const name = id && (await nameOf(db, area, id));
    const send = res.json.bind(res);

    async function record(answer) {
      const action = actions[route] ?? `${method} ${path}`;
      const subject = subjects[route]?.(answer, req.body) ?? name ?? (answer.id ? await nameOf(db, area, answer.id) : null);
      await addActivity(db, { userId: req.user.id, action: typeof action === 'function' ? action(answer) : action, subject });
    }

    res.json = (answer) => {
      if (res.statusCode >= 400) return send(answer);
      // The change is already made, so a failure here must not look like a failed change.
      record(answer)
        .catch((error) => console.error('Activity not recorded:', error.message))
        .then(() => send(answer));
      return res;
    };
    return next();
  };
}
