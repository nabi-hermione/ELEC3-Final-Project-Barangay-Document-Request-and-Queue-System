// Error class for problems the user can fix (bad input, wrong status, ...)
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function notFound(req, res) {
  res.status(404).json({ error: 'Not found.' });
}

// Error-handling middleware (4 arguments). Express 5 also sends rejected async handlers here.
export function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.expose && err.status < 500) {
    return res.status(err.status).json({ error: err.message });   // e.g. body too large
  }
  // anything else is a bug: log it, but do not show the details to the user
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
}
