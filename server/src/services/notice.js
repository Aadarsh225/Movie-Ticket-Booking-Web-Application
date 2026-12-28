import { gte, isNull, or } from 'drizzle-orm';
import { notice } from '../db/schema.js';
import { indianDate } from '../time.js';

const fields = { text: notice.text, lastDay: notice.lastDay };

// An empty text means there is nothing to announce.
export async function getNotice(db) {
  const [row] = await db
    .select(fields)
    .from(notice)
    .where(or(isNull(notice.lastDay), gte(notice.lastDay, indianDate())));
  return row ?? { text: '', lastDay: null };
}

export async function setNotice(db, { text, lastDay }) {
  const values = { text, lastDay: text ? lastDay : null };
  const [row] = await db.insert(notice).values(values).onConflictDoUpdate({ target: notice.id, set: values }).returning(fields);
  return row;
}
