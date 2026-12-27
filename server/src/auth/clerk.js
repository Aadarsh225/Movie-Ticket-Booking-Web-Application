import { clerkMiddleware, createClerkClient } from '@clerk/express';

export function clerkOptions(env) {
  return {
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    secretKey: env.CLERK_SECRET_KEY,
    jwtKey: env.CLERK_JWT_KEY,
  };
}

// Only reads the token; routes decide whether one is required.
export function readToken(env) {
  return clerkMiddleware({ ...clerkOptions(env), authorizedParties: [env.CLIENT_URL] });
}

// Returns a function that loads a customer's profile from Clerk, or null if the account no longer exists.
export function createProfileLoader(env) {
  const clerk = createClerkClient(clerkOptions(env));
  return async (clerkId) => {
    try {
      const user = await clerk.users.getUser(clerkId);
      const email = (user.primaryEmailAddress ?? user.emailAddresses[0]).emailAddress;
      return { name: user.fullName || email.split('@')[0], email, imageUrl: user.imageUrl };
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  };
}
