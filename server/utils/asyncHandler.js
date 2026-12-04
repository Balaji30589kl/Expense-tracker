// Express 4 does not catch rejected promises from async route handlers. Without this
// wrapper, an error thrown inside `async (req, res) => {...}` becomes an unhandled
// rejection (which crashes Node >= 15) and the request hangs. The wrapper forwards
// the error to next(), which routes it to the central error handler.
module.exports = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
