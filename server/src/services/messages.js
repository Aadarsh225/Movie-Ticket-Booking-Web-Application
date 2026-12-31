import { and, asc, avg, count, desc, eq, gt, ilike, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { messages, users } from '../db/schema.js';
import { HttpError } from '../errors.js';
import { containsPattern } from './search.js';

const PER_PAGE = 20;
// Unanswered messages per customer, so that one account cannot flood the staff.
const MAX_OPEN = 5;

const view = { id: messages.id, topic: messages.topic, text: messages.text, answer: messages.answer, answeredAt: messages.answeredAt, createdAt: messages.createdAt };

// How long customers waited on average for the answers of the last 30 days, or null without any.
async function averageWait(db) {
  const [{ seconds }] = await db
    .select({ seconds: avg(sql`extract(epoch from ${messages.answeredAt} - ${messages.createdAt})`).mapWith(Number) })
    .from(messages)
    .where(gt(messages.answeredAt, sql`now() - interval '30 days'`));
  return seconds;
}

export async function listOwnMessages(db, user, page) {
  const where = eq(messages.userId, user.id);
  const [items, total, answerSeconds] = await Promise.all([
    db.select(view).from(messages).where(where).orderBy(desc(messages.createdAt), messages.id).limit(PER_PAGE).offset((page - 1) * PER_PAGE),
    db.$count(messages, where),
    averageWait(db),
  ]);
  return { items, page, pages: Math.ceil(total / PER_PAGE), total, answerSeconds };
}

export function sendMessage(db, user, { topic, text }) {
  return db.transaction(async (tx) => {
    // Messages by one customer are counted one at a time.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
    const open = await tx.$count(messages, and(eq(messages.userId, user.id), isNull(messages.answeredAt)));
    if (open >= MAX_OPEN) throw new HttpError(409, 'TOO_MANY_MESSAGES', `You have ${MAX_OPEN} messages without an answer. Please wait for a reply first.`);
    const [message] = await tx.insert(messages).values({ userId: user.id, topic, text }).returning(view);
    return message;
  });
}

// Only while nobody has answered, so a conversation never loses its question.
export async function withdrawMessage(db, user, id) {
  const own = and(eq(messages.id, id), eq(messages.userId, user.id));
  const [message] = await db.delete(messages).where(and(own, isNull(messages.answeredAt))).returning({ id: messages.id });
  if (message) return;
  if (await db.$count(messages, own)) throw new HttpError(409, 'ALREADY_ANSWERED', 'This message has just been answered, so it stays. Reload the page to read the answer.');
  throw new HttpError(404, 'MESSAGE_NOT_FOUND', 'This message does not exist.');
}

// Messages that wait for an answer come first, the oldest at the top; then the latest answers.
// `waiting`, `waitingByTopic` and `answerSeconds` are about every message.
export async function listMessages(db, { page, topic, q, state, limit = PER_PAGE }) {
  const matches = q ? or(...[messages.text, messages.answer, users.name, users.email].map((column) => ilike(column, containsPattern(q)))) : undefined;
  const where = and(topic && eq(messages.topic, topic), state && isNull(messages.answeredAt), matches);
  const [items, [{ total }], open, answerSeconds] = await Promise.all([
    db
      .select({ ...view, user: { id: users.id, name: users.name, email: users.email } })
      .from(messages)
      .innerJoin(users, eq(users.id, messages.userId))
      .where(where)
      .orderBy(desc(isNull(messages.answeredAt)), desc(messages.answeredAt), asc(messages.createdAt), messages.id)
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ total: count() }).from(messages).innerJoin(users, eq(users.id, messages.userId)).where(where),
    db.select({ topic: messages.topic, count: count() }).from(messages).where(isNull(messages.answeredAt)).groupBy(messages.topic),
    averageWait(db),
  ]);
  const waitingByTopic = Object.fromEntries(open.map((row) => [row.topic, row.count]));
  return { items, page, pages: Math.ceil(total / limit), total, waiting: open.reduce((sum, row) => sum + row.count, 0), waitingByTopic, answerSeconds };
}

export async function answerMessage(db, id, answer) {
  // Only an open message, so two administrators cannot overwrite each other.
  const [message] = await db
    .update(messages)
    .set({ answer, answeredAt: new Date() })
    .where(and(eq(messages.id, id), isNull(messages.answeredAt)))
    .returning(view);
  if (message) return message;
  if (await db.$count(messages, eq(messages.id, id))) throw new HttpError(409, 'ALREADY_ANSWERED', 'Someone has already answered this message.');
  throw new HttpError(404, 'MESSAGE_NOT_FOUND', 'This message does not exist.');
}
// The customer reads the new text on the site. The time of the answer stays, because it says how long they waited.
export async function correctAnswer(db, id, answer) {
  const [message] = await db
    .update(messages)
    .set({ answer })
    .where(and(eq(messages.id, id), isNotNull(messages.answeredAt)))
    .returning(view);
  if (message) return message;
  if (await db.$count(messages, eq(messages.id, id))) throw new HttpError(409, 'NOT_ANSWERED', 'This message has no answer yet.');
  throw new HttpError(404, 'MESSAGE_NOT_FOUND', 'This message does not exist.');
}
