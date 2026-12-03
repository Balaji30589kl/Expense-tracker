const express = require("express");
const rateLimit = require("express-rate-limit");
const config = require("../config/config");
const requireAuth = require("../middleware/requireAuth");
const asyncHandler = require("../utils/asyncHandler");
const auth = require("../Controllers/AuthController");

const authRouter = express.Router();

const limiterDefaults = { standardHeaders: "draft-7", legacyHeaders: false };

// Slows down password guessing: limited FAILED attempts per IP per 15 minutes.
// Successful requests are not counted, so normal use never locks a user out.
const authLimiter = rateLimit({
  ...limiterDefaults,
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimit,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts. Please try again in a few minutes." },
});

// Password-reset emails are counted whether or not they "succeed" (the endpoint always
// answers 200), so it cannot be used to flood someone's inbox.
const resetLimiter = rateLimit({
  ...limiterDefaults,
  windowMs: 60 * 60 * 1000,
  limit: config.resetRateLimit,
  message: { error: "Too many reset requests. Please try again later." },
});

authRouter.post("/signup", authLimiter, asyncHandler(auth.signUp));
authRouter.post("/signin", authLimiter, asyncHandler(auth.signIn));
authRouter.post("/refresh", asyncHandler(auth.refresh));
authRouter.post("/signout", asyncHandler(auth.signOut));
authRouter.get("/me", requireAuth, asyncHandler(auth.me));
authRouter.post("/forgot-password", resetLimiter, asyncHandler(auth.forgotPassword));
authRouter.post("/reset-password", authLimiter, asyncHandler(auth.resetPassword));

module.exports = authRouter;
