// Centralised, validated configuration. Every environment variable the server
// reads is listed here, so there is exactly one place to look.
const env = process.env;

const isProduction = env.NODE_ENV === "production";
const isTest = env.NODE_ENV === "test";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const frontendOrigins = (env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const config = {
  isProduction,
  isTest,
  port: Number(env.PORT) || 8000,
  mongoUrl: env.MONGO_URL,
  jwtSecret: env.JWT_SECRET,

  // Two-token session: a short-lived access token (JWT) proves identity on every
  // request; a long-lived, single-use refresh token (opaque, stored hashed) is
  // exchanged for a new pair when the access token expires.
  accessTokenTtlMs: Number(env.ACCESS_TOKEN_TTL_MS) || 15 * MINUTE,
  refreshTokenTtlMs: Number(env.REFRESH_TOKEN_TTL_MS) || 7 * DAY,
  // Two tabs refreshing at the same instant both present the same refresh token.
  // Within this window a reused token is treated as that benign race, not theft.
  refreshReuseGraceMs: Number(env.REFRESH_REUSE_GRACE_MS ?? 30 * 1000),
  accessCookieName: "et_session",
  refreshCookieName: "et_refresh",
  refreshCookiePath: "/api/auth", // the refresh cookie is only ever sent to auth routes

  frontendOrigins,
  // Used to build links in emails (password reset).
  appUrl: env.APP_URL || frontendOrigins[0],
  // "lax" works when client and API share a site (localhost:3000 -> localhost:8000).
  // If they are deployed on different sites, set COOKIE_SAMESITE=none (requires HTTPS).
  cookieSameSite: env.COOKIE_SAMESITE || "lax",
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : isProduction,
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 12,
  authRateLimit: Number(env.AUTH_RATE_LIMIT) || 20, // failed attempts per 15 min per IP
  resetRateLimit: Number(env.RESET_RATE_LIMIT) || 5, // password-reset emails per hour per IP
  passwordResetTtlMs: 30 * MINUTE,
  trustProxy: env.TRUST_PROXY === "true",

  // Email (password reset). Without SMTP settings, emails are logged to the console
  // (and optionally written to DEV_MAIL_FILE) instead of being sent - fine for dev.
  smtp: env.SMTP_HOST
    ? {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT) || 587,
        secure: env.SMTP_SECURE === "true",
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      }
    : null,
  mailFrom: env.MAIL_FROM || "Expense Tracker <no-reply@expense-tracker.local>",
  devMailFile: isProduction ? null : env.DEV_MAIL_FILE || null,
};

// Fail fast: refuse to start with a missing or obviously weak configuration
// instead of failing later on the first request.
config.assertValid = () => {
  const missing = ["MONGO_URL", "JWT_SECRET"].filter((key) => !env[key]);
  if (missing.length) {
    throw new Error(`Missing required environment variable(s): ${missing.join(", ")}`);
  }
  if (isProduction && env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production");
  }
  if (config.cookieSameSite === "none" && !config.cookieSecure) {
    throw new Error("COOKIE_SAMESITE=none requires COOKIE_SECURE=true (HTTPS)");
  }
  if (isProduction && !config.smtp) {
    console.warn("[config] SMTP_HOST is not set: password-reset emails will only be logged.");
  }
};

module.exports = config;
