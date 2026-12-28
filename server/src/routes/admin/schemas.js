import { z } from 'zod';

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const languageCode = z.string().regex(/^[a-z]{2,3}$/, 'Use a language code such as en or hi');

// An empty text means none.
export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((text) => text || null);

// For PATCH: every field is optional, but an empty change is a mistake.
export const patchOf = (schema) => schema.partial().refine((value) => Object.keys(value).length > 0, 'Send at least one change');
