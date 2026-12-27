import { HttpError } from '../errors.js';

const requestErrors = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'The request is not valid JSON.'],
  'entity.too.large': [413, 'TOO_LARGE', 'The request is too large.'],
};

export function notFound(req, res, next) {
  next(new HttpError(404, 'NOT_FOUND', 'This address does not exist.'));
}

// Express recognises error handlers by their four parameters.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  let known = error;
  if (!(error instanceof HttpError)) {
    if (requestErrors[error.type]) known = new HttpError(...requestErrors[error.type]);
    else if (error instanceof URIError) known = new HttpError(400, 'BAD_REQUEST', 'The address is not valid.');
    else {
      console.error(`${req.method} ${req.path} failed:`, error);
      known = new HttpError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Try again shortly.');
    }
  }

  const { status, code, message, details } = known;
  res.status(status).json({ error: { code, message, details } });
}
