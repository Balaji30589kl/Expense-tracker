const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const config = require("./config/config");
const authRouter = require("./Routes/AuthRoute");
const transactionRouter = require("./Routes/TransactionRoute");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const { TRANSACTION_TYPES, CATEGORIES } = require("./Model/categories");

// Builds the Express app WITHOUT connecting to a database or listening on a port.
// Keeping this separate from index.js lets the tests import the app directly.
function createApp() {
  const app = express();

  if (config.trustProxy) app.set("trust proxy", 1); // real client IP behind a proxy (rate limiting)

  // Middleware order matters: security headers -> CORS -> body/cookie parsing -> routes -> errors.
  app.use(helmet()); // secure HTTP headers (and removes X-Powered-By)
  app.use(
    cors({
      origin: config.frontendOrigins,
      methods: ["GET", "POST", "PATCH", "DELETE"],
      exposedHeaders: ["Content-Disposition"], // lets the client read the CSV filename
      credentials: true, // allow the browser to send the session cookie
    })
  );
  app.use(express.json({ limit: "10kb" })); // built-in JSON parser; size cap limits abuse
  app.use(cookieParser());
  if (!config.isTest) app.use(morgan(config.isProduction ? "combined" : "dev"));

  app.get("/", (req, res) => res.json({ msg: "SERVER IS READY TO USE" }));
  app.get("/api/health", (req, res) =>
    res.json({ status: "ok", db: mongoose.connection.readyState === 1 ? "connected" : "disconnected" })
  );

  // Public reference data: lets the client build its type/category pickers from the
  // same lists the server validates against (one source of truth).
  app.get("/api/meta", (req, res) => res.json({ types: TRANSACTION_TYPES, categories: CATEGORIES }));

  app.use("/api/auth", authRouter);
  app.use("/api/transactions", transactionRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
