// An error that carries the HTTP status code the client should receive.
// Controllers throw it; the central error handler turns it into a JSON response.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

module.exports = HttpError;
