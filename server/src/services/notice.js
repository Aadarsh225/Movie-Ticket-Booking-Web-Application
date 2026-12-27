import { notice } from '../db/schema.js';

// An empty text means there is nothing to announce.
export async function getNotice(db) {
  const [row] = await db.select({ text: notice.text }).from(notice);
  return row ?? { text: '' };
}

export async function setNotice(db, text) {
  const [row] = await db.insert(notice).values({ text }).onConflictDoUpdate({ target: notice.id, set: { text } }).returning({ text: notice.text });
  return row;
}
