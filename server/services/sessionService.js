// Session management: short-lived access tokens + rotating refresh tokens.
//
//  access token  : JWT (HS256), 15 min, httpOnly cookie `et_session`, sent to every route.
//  refresh token : random 48 bytes, 7 days, httpOnly cookie `et_refresh`, sent ONLY to
//                  /api/auth (cookie path). Stored in MongoDB as a SHA-256 hash.
//
// Rotation: every refresh consumes the presented token and issues a new one in the
// same "family". If an already-consumed token is presented again (outside a short
// grace window for simultaneous tabs), someone is replaying a stolen token, so the
// whole family is revoked and both the thief and the victim must sign in again.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const config = require("../config/config");
const RefreshToken = require("../Model/RefreshTokenModel");

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const newOpaqueToken = () => crypto.randomBytes(48).toString("base64url");

const baseCookie = () => ({
  httpOnly: true, // JavaScript in the browser cannot read it, so XSS cannot steal it
  secure: config.cookieSecure, // only sent over HTTPS in production
  sameSite: config.cookieSameSite, // not sent on cross-site requests (CSRF defence)
});
const accessCookie = () => ({ ...baseCookie(), path: "/" });
const refreshCookie = () => ({ ...baseCookie(), path: config.refreshCookiePath });

function signAccessToken(userId) {
  return jwt.sign({ sub: String(userId) }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: Math.max(1, Math.floor(config.accessTokenTtlMs / 1000)),
  });
}

async function createRefreshToken(userId, family = crypto.randomUUID()) {
  const token = newOpaqueToken();
  await RefreshToken.create({
    userId: String(userId),
    tokenHash: sha256(token),
    family,
    expiresAt: new Date(Date.now() + config.refreshTokenTtlMs),
  });
  return { token, tokenHash: sha256(token) };
}

function setSessionCookies(res, accessToken, refreshToken) {
  res.cookie(config.accessCookieName, accessToken, { ...accessCookie(), maxAge: config.accessTokenTtlMs });
  res.cookie(config.refreshCookieName, refreshToken, { ...refreshCookie(), maxAge: config.refreshTokenTtlMs });
}

function clearSessionCookies(res) {
  res.clearCookie(config.accessCookieName, accessCookie());
  res.clearCookie(config.refreshCookieName, refreshCookie());
}

// Called after a successful sign-in: starts a new token family.
async function startSession(res, userId) {
  const { token } = await createRefreshToken(userId);
  setSessionCookies(res, signAccessToken(userId), token);
}

// Exchanges a refresh token for a new pair. Returns:
//   { status: "rotated", userId }      new cookies set
//   { status: "superseded", userId }   benign race: another tab rotated it a moment ago;
//                                      the browser already holds the newer cookies
//   { status: "invalid" }              unknown / expired / revoked (cookies cleared)
async function rotateRefreshToken(res, presentedToken) {
  if (typeof presentedToken !== "string" || !presentedToken) return { status: "invalid" };
  const record = await RefreshToken.findOne({ tokenHash: sha256(presentedToken) });

  if (!record || record.expiresAt <= new Date()) {
    clearSessionCookies(res);
    return { status: "invalid" };
  }

  if (record.revokedAt) {
    const age = Date.now() - record.revokedAt.getTime();
    if (record.replacedByHash && age <= config.refreshReuseGraceMs) {
      return { status: "superseded", userId: record.userId };
    }
    // Reuse of a consumed token: assume theft and kill the whole family.
    await RefreshToken.updateMany({ family: record.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
    clearSessionCookies(res);
    return { status: "invalid", reuseDetected: true };
  }

  const next = await createRefreshToken(record.userId, record.family);
  // Atomic "consume": only succeeds if nobody else consumed this token in between.
  const consumed = await RefreshToken.updateOne(
    { _id: record._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByHash: next.tokenHash } }
  );
  if (consumed.modifiedCount === 0) {
    await RefreshToken.deleteOne({ tokenHash: next.tokenHash });
    return { status: "superseded", userId: record.userId };
  }

  setSessionCookies(res, signAccessToken(record.userId), next.token);
  return { status: "rotated", userId: record.userId };
}

// Sign-out: revoke the presented refresh token (if any) and clear cookies.
async function endSession(res, presentedToken) {
  if (typeof presentedToken === "string" && presentedToken) {
    await RefreshToken.updateOne({ tokenHash: sha256(presentedToken), revokedAt: null }, { $set: { revokedAt: new Date() } });
  }
  clearSessionCookies(res);
}

// "Sign out everywhere" - used after a password reset.
async function revokeAllSessions(userId) {
  await RefreshToken.updateMany({ userId: String(userId), revokedAt: null }, { $set: { revokedAt: new Date() } });
}

module.exports = { startSession, rotateRefreshToken, endSession, revokeAllSessions, clearSessionCookies, sha256 };
