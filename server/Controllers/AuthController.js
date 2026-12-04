const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const config = require("../config/config");
const User = require("../Model/UserModel");
const { EMAIL_COLLATION } = require("../Model/UserModel");
const HttpError = require("../utils/HttpError");
const { sendMail } = require("../utils/mailer");
const session = require("../services/sessionService");
const {
  validateSignUp,
  validateSignIn,
  validateForgotPassword,
  validateResetPassword,
} = require("../utils/validators");

// Used when the email does not exist, so a failed login takes the same time whether
// or not the account exists (prevents discovering registered emails by timing).
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", config.bcryptRounds);

const isBcryptHash = (value) => /^\$2[aby]\$\d{2}\$/.test(value);

const toPublicUser = (user) => ({
  id: user._id.toString(),
  username: user.Username,
  email: user.Email,
});

// Accounts created before hashing was added still hold a plaintext password. On a
// successful login we compare it in constant time and upgrade it to a bcrypt hash,
// so old accounts are migrated transparently without forcing a password reset.
async function verifyPassword(user, password) {
  if (isBcryptHash(user.Password)) return bcrypt.compare(password, user.Password);

  const stored = Buffer.from(String(user.Password));
  const given = Buffer.from(password);
  const matches = stored.length === given.length && crypto.timingSafeEqual(stored, given);
  if (matches) {
    const hash = await bcrypt.hash(password, config.bcryptRounds);
    await User.updateOne({ _id: user._id }, { $set: { Password: hash } });
  }
  return matches;
}

// POST /api/auth/signup
exports.signUp = async (req, res) => {
  const { username, email, password } = validateSignUp(req.body);

  const existing = await User.findOne({ Email: email }).collation(EMAIL_COLLATION);
  if (existing) throw new HttpError(409, "An account with this email already exists");

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  try {
    await User.create({ Username: username, Email: email, Password: passwordHash });
  } catch (err) {
    // Two sign-ups raced past the check above; the unique index caught it.
    if (err.code === 11000) throw new HttpError(409, "An account with this email already exists");
    throw err;
  }
  res.status(201).json({ message: "Account created. Please sign in." });
};

// POST /api/auth/signin
exports.signIn = async (req, res) => {
  const { email, password } = validateSignIn(req.body);

  const user = await User.findOne({ Email: email }).collation(EMAIL_COLLATION).select("+Password");
  let valid = false;
  if (user) {
    valid = await verifyPassword(user, password);
  } else {
    await bcrypt.compare(password, DUMMY_HASH); // equalise response time
  }
  // Same message for "no such email" and "wrong password": don't reveal which one.
  if (!valid) throw new HttpError(401, "Invalid email or password");

  await session.startSession(res, user._id);
  res.json({ user: toPublicUser(user) });
};

// POST /api/auth/refresh - exchange the refresh cookie for a new access + refresh pair.
exports.refresh = async (req, res) => {
  const result = await session.rotateRefreshToken(res, req.cookies?.[config.refreshCookieName]);
  if (result.status === "invalid") throw new HttpError(401, "Your session has expired. Please sign in again");

  const user = await User.findById(result.userId);
  if (!user) {
    session.clearSessionCookies(res);
    throw new HttpError(401, "Your account no longer exists");
  }
  res.json({ user: toPublicUser(user) });
};

// GET /api/auth/me  (requires auth) - lets the client restore a session after reload
exports.me = async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) {
    session.clearSessionCookies(res);
    throw new HttpError(401, "Your account no longer exists");
  }
  res.json({ user: toPublicUser(user) });
};

// POST /api/auth/signout - revokes the refresh token and clears both cookies
exports.signOut = async (req, res) => {
  await session.endSession(res, req.cookies?.[config.refreshCookieName]);
  res.status(204).end();
};

const RESET_RESPONSE = { message: "If an account exists for that email, a reset link has been sent." };

// POST /api/auth/forgot-password
// Always answers the same way, whether or not the email is registered, so the
// endpoint can't be used to discover accounts.
exports.forgotPassword = async (req, res) => {
  const { email } = validateForgotPassword(req.body);
  const user = await User.findOne({ Email: email }).collation(EMAIL_COLLATION);

  if (user) {
    const token = crypto.randomBytes(32).toString("hex"); // sent by email, never stored
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetHash: session.sha256(token),
          passwordResetExpires: new Date(Date.now() + config.passwordResetTtlMs),
        },
      }
    );
    const link = `${config.appUrl}/reset-password?token=${token}`;
    const minutes = Math.round(config.passwordResetTtlMs / 60000);
    // Not awaited: the response time must not reveal whether an email was sent.
    sendMail({
      to: user.Email,
      subject: "Reset your Expense Tracker password",
      text: `Hi ${user.Username},\n\nReset your password using this link (valid for ${minutes} minutes):\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
      html: `<p>Hi ${user.Username.replace(/[<>&"]/g, "")},</p><p><a href="${link}">Reset your password</a> (valid for ${minutes} minutes).</p><p>If you didn't ask for this, you can ignore this email.</p>`,
    }).catch((err) => console.error("[mailer] failed to send reset email:", err.message));
  }
  res.json(RESET_RESPONSE);
};

// POST /api/auth/reset-password
exports.resetPassword = async (req, res) => {
  const { token, password } = validateResetPassword(req.body);

  const user = await User.findOne({
    passwordResetHash: session.sha256(token),
    // sanitizeFilter neutralises $-operators from user input; operators built by our
    // own code must be marked trusted, or they would be treated as literal values.
    passwordResetExpires: mongoose.trusted({ $gt: new Date() }),
  });
  if (!user) throw new HttpError(400, "This reset link is invalid or has expired");

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  // Single use: the token is cleared in the same update that sets the new password.
  const result = await User.updateOne(
    { _id: user._id, passwordResetHash: session.sha256(token) },
    { $set: { Password: passwordHash, passwordResetHash: null, passwordResetExpires: null } }
  );
  if (result.modifiedCount === 0) throw new HttpError(400, "This reset link is invalid or has expired");

  // Anyone who had a session (possibly the reason for the reset) is signed out everywhere.
  await session.revokeAllSessions(user._id);
  session.clearSessionCookies(res);
  res.json({ message: "Your password has been reset. Please sign in." });
};
