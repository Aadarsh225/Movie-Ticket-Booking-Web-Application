import { eq, sql } from 'drizzle-orm';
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

export const publicUser = ({ id, name, email, imageUrl, role, wantsReminders, wantsReviewRequests, wantsOpenings }) => ({ id, name, email, imageUrl, role, wantsReminders, wantsReviewRequests, wantsOpenings });

export async function chooseEmails(db, user, choices) {
  const [saved] = await db.update(users).set(choices).where(eq(users.id, user.id)).returning();
  return saved;
}

export async function makeAdmin(db, email) {
  const matches = await db.select().from(users).where(eq(sql`lower(${users.email})`, email.toLowerCase()));
  if (matches.length === 0) throw new Error(`No user has the email ${email}. Sign in to the site once, then try again.`);
  if (matches.length > 1) throw new Error(`Several users have the email ${email}. Nothing was changed.`);
  await db.update(users).set({ role: 'admin' }).where(eq(users.id, matches[0].id));
}
