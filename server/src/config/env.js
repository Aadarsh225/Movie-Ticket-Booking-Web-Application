import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const schema = z
  .object({
    // No default: a live server without it would silently lose its production safeguards.
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    CLERK_PUBLISHABLE_KEY: z.string().regex(/^pk_(test|live)_/, 'Expected a Clerk publishable key'),
    CLERK_SECRET_KEY: z.string().regex(/^sk_(test|live)_/, 'Expected a Clerk secret key'),
    // Optional: verifies tokens without fetching Clerk's public key.
    CLERK_JWT_KEY: z.string().optional(),
    // How many proxies stand in front of the API. Needed to tell visitors apart for rate limits.
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    CLIENT_URL: z.url().transform((url) => new URL(url).origin),
    // Inngest dashboard. Without it, a production server refuses to run background jobs.
    INNGEST_SIGNING_KEY: z.string().startsWith('signkey-').optional(),
    // Optional: only importing movies needs it.
    TMDB_ACCESS_TOKEN: z.string().optional(),
    // Optional: without a host no emails are sent.
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.email().optional(),
    DEMO_PAYMENTS: z.enum(['true', 'false']).optional(),
  })
  .superRefine((env, context) => {
    if (!env.SMTP_HOST) return;
    for (const name of ['SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM']) if (!env[name]) context.addIssue({ code: 'custom', path: [name], message: 'Needed when SMTP_HOST is set' });
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.DEMO_PAYMENTS === 'true', {
    path: ['DEMO_PAYMENTS'],
    message: 'Only demo payments exist, so tickets would be free. Set this to true to accept that in production',
  });

export function parseEnv(source) {
  const result = schema.safeParse(source);
  if (!result.success) {
    // Names and reasons only: values may be secrets.
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

export function loadEnv() {
  const file = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
  return parseEnv(process.env);
}
