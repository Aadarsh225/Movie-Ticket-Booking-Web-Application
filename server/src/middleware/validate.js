import { HttpError } from '../errors.js';

// Pass Zod schemas for body, query or params; parsed values are placed on req.valid.
export function validate(schemas) {
  return (req, res, next) => {
    const valid = {};
    const details = [];
    for (const [part, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) valid[part] = result.data;
      else details.push(...result.error.issues.map(({ path, message }) => ({ field: path.join('.') || part, message })));
    }
    if (details.length) throw new HttpError(400, 'VALIDATION_FAILED', 'Some of the information is not valid.', details);
    req.valid = valid;
    next();
  };
}
