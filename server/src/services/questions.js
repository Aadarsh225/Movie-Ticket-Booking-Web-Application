import { asc, eq } from 'drizzle-orm';
import { questions } from '../db/schema.js';
import { HttpError } from '../errors.js';

const view = { id: questions.id, question: questions.question, answer: questions.answer };

const found = ([row]) => {
  if (!row) throw new HttpError(404, 'QUESTION_NOT_FOUND', 'This question does not exist.');
  return row;
};

// In the order in which staff wrote them.
export const listQuestions = (db) => db.select(view).from(questions).orderBy(asc(questions.createdAt), questions.id);

export const createQuestion = async (db, values) => found(await db.insert(questions).values(values).returning(view));

export const updateQuestion = async (db, id, values) => found(await db.update(questions).set(values).where(eq(questions.id, id)).returning(view));

export const removeQuestion = async (db, id) => found(await db.delete(questions).where(eq(questions.id, id)).returning(view));
