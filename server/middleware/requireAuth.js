const jwt = require("jsonwebtoken");
const config = require("../config/config");
const HttpError = require("../utils/HttpError");

// Authentication middleware. Reads the short-lived access JWT from the httpOnly
// session cookie, verifies its signature and expiry, and exposes the user's id as
// req.userId. Downstream handlers trust ONLY req.userId, never a user id sent by the
// client. When it expires the client calls POST /api/auth/refresh and retries.
module.exports = function requireAuth(req, res, next) {
  const token = req.cookies?.[config.accessCookieName];
  if (!token) return next(new HttpError(401, "Please sign in to continue"));

  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    req.userId = payload.sub;
    return next();
  } catch {
    return next(new HttpError(401, "Your session has expired. Please sign in again"));
  }
};
