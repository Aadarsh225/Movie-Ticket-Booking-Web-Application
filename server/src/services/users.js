import { eq } from 'drizzle-orm';
import { users } from '../db/schema.js';

export const findUser = (db, clerkId) => db.query.users.findFirst({ where: eq(users.clerkId, clerkId) });

// Clerk owns the profile and we own the role, so an update never touches the role.
export async function saveProfile(db, clerkId, profile) {
  const [user] = await db
    .insert(users)
    .values({ clerkId, ...profile })
    .onConflictDoUpdate({ target: users.clerkId, set: { ...profile, updatedAt: new Date() } })
    .returning();
  return user;
}

export const publicUser = ({ id, name, email, imageUrl, role }) => ({ id, name, email, imageUrl, role });

