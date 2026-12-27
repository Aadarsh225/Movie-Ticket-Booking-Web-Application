import { count, desc, eq, ilike, or } from 'drizzle-orm';
import { users } from '../../db/schema.js';
import { HttpError } from '../../errors.js';
import { containsPattern } from '../search.js';

const view = { id: users.id, name: users.name, email: users.email, imageUrl: users.imageUrl, role: users.role, createdAt: users.createdAt };

export async function listUsers(db, { q, page, limit }) {
  const where = q ? or(ilike(users.name, containsPattern(q)), ilike(users.email, containsPattern(q))) : undefined;
  const [items, [{ total }]] = await Promise.all([
    // Administrators come first.
    db.select(view).from(users).where(where).orderBy(desc(users.role), desc(users.createdAt), users.id).limit(limit).offset((page - 1) * limit),
    db.select({ total: count() }).from(users).where(where),
  ]);
  return { items, page, pages: Math.ceil(total / limit), total };
}

export async function setRole(db, id, role) {
  return db.transaction(async (tx) => {
    // Locking every administrator, in one order, stops two of them removing each other at the same moment.
    const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).orderBy(users.id).for('update');
    if (role === 'user' && admins.length === 1 && admins[0].id === id) {
      throw new HttpError(409, 'LAST_ADMIN', 'This is the only administrator. Make someone else an administrator first.');
    }
    const [user] = await tx.update(users).set({ role }).where(eq(users.id, id)).returning(view);
    if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'This user does not exist.');
    return user;
  });
}
