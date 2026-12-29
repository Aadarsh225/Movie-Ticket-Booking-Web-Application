import { HttpError } from '../errors.js';

export const CHECK_VIOLATION = '23514';
export const UNIQUE_VIOLATION = '23505';
export const FOREIGN_KEY_VIOLATIONS = ['23503', '23001'];
export const EXCLUSION_VIOLATION = '23P01';

const codeOf = (error) => error.cause?.code;

// Runs a query and turns the expected database refusals into errors a person can act on.
export async function refuse(codes, query, status, code, message) {
  try {
    return await query;
  } catch (error) {
    if ([codes].flat().includes(codeOf(error))) throw new HttpError(status, code, message);
    throw error;
  }
}

// Deletes a row, or archives it when other records still need it.
export async function deleteOrArchive(remove, archive) {
  try {
    await remove();
    return 'deleted';
  } catch (error) {
    if (!FOREIGN_KEY_VIOLATIONS.includes(codeOf(error))) throw error;
    await archive();
    return 'archived';
  }
}
