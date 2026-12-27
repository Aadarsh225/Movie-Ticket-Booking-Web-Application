import { z } from 'zod';

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

// For PATCH: every field is optional, but an empty change is a mistake.
export const patchOf = (schema) => schema.partial().refine((value) => Object.keys(value).length > 0, 'Send at least one change');
