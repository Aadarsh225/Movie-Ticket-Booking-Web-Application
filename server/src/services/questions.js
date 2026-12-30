import { asc, eq, sql } from 'drizzle-orm';
import { questions } from '../db/schema.js';
import { HttpError } from '../errors.js';

const view = { id: questions.id, question: questions.question, answer: questions.answer };

const found = ([row]) => {
  if (!row) throw new HttpError(404, 'QUESTION_NOT_FOUND', 'This question does not exist.');
  return row;
};

// In the order that staff chose.
export const listQuestions = (db) => db.select(view).from(questions).orderBy(asc(questions.position), asc(questions.createdAt), questions.id);

const last = sql`(select coalesce(max(position), 0) + 1 from questions)`;

export const createQuestion = async (db, values) => found(await db.insert(questions).values({ ...values, position: last }).returning(view));

export async function orderQuestions(db, ids) {
  return db.transaction(async (tx) => {
    const known = await tx.select({ id: questions.id }).from(questions).orderBy(questions.id).for('update');
    const wanted = new Set(ids);
    if (ids.length !== known.length || !known.every(({ id }) => wanted.has(id))) {
      throw new HttpError(409, 'QUESTIONS_CHANGED', 'Someone added or deleted a question in the meantime. Load the page again.');
    }
    for (const [index, id] of ids.entries()) await tx.update(questions).set({ position: index + 1 }).where(eq(questions.id, id));
    return listQuestions(tx);
  });
}

export const updateQuestion = async (db, id, values) => found(await db.update(questions).set(values).where(eq(questions.id, id)).returning(view));

export const removeQuestion = async (db, id) => found(await db.delete(questions).where(eq(questions.id, id)).returning(view));
