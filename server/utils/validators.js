// Request validation. Every value from the client is checked for TYPE as well as
// content. The type check is what blocks NoSQL injection: `{ "$ne": null }` is an
// object, not a string, so it is rejected before it ever reaches a query.
const HttpError = require("./HttpError");
const { TRANSACTION_TYPES, ALL_CATEGORIES, isValidCategory } = require("../Model/categories");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const RESET_TOKEN_PATTERN = /^[a-f\d]{64}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

function asObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Request body must be a JSON object");
  }
  return body;
}

function readString(body, field, { min = 1, max = 200, trim = true } = {}) {
  const raw = body[field];
  if (typeof raw !== "string") throw new HttpError(400, `${field} is required and must be text`);
  const value = trim ? raw.trim() : raw;
  if (value.length < min) {
    throw new HttpError(400, min === 1 ? `${field} is required` : `${field} must be at least ${min} characters`);
  }
  if (value.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return value;
}

function readEmail(body) {
  const email = readString(body, "email", { max: 254 }).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new HttpError(400, "email is not a valid email address");
  return email;
}

function readNewPassword(body, field = "password") {
  const password = readString(body, field, { min: 6, max: 72, trim: false });
  // bcrypt only uses the first 72 BYTES of a password; reject longer ones explicitly
  // instead of silently ignoring the tail.
  if (Buffer.byteLength(password, "utf8") > 72) throw new HttpError(400, "password is too long");
  return password;
}

// Returns the amount in integer PAISE. Accepts 250, 250.5 or "250.50".
function readAmountPaise(body) {
  const raw = body.amount;
  const amount = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof amount !== "number" || !Number.isFinite(amount)) {
    throw new HttpError(400, "amount must be a number");
  }
  if (amount <= 0) throw new HttpError(400, "amount must be greater than 0");
  if (amount > 1e9) throw new HttpError(400, "amount is too large");
  // 1.005 * 100 is 100.49999... in floating point; trimming to 4 decimals first makes
  // the rounding match what a person expects (1.005 -> 101 paise).
  const paise = Math.round(Number((amount * 100).toFixed(4)));
  if (paise < 1) throw new HttpError(400, "amount must be at least 0.01");
  return paise;
}

function readType(body) {
  if (!TRANSACTION_TYPES.includes(body.type)) {
    throw new HttpError(400, `type must be one of: ${TRANSACTION_TYPES.join(", ")}`);
  }
  return body.type;
}

function readDate(value, field) {
  if (typeof value !== "string" || value.length > 40) throw new HttpError(400, `${field} must be an ISO date string`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${field} is not a valid date`);
  return date;
}

function readOccurredAt(body) {
  const date = readDate(body.occurredAt, "occurredAt");
  if (date.getTime() > Date.now() + DAY_MS) throw new HttpError(400, "occurredAt cannot be in the future");
  if (date.getFullYear() < 1970) throw new HttpError(400, "occurredAt is too far in the past");
  return date;
}

exports.validateSignUp = (input) => {
  const body = asObject(input);
  return {
    username: readString(body, "username", { max: 50 }),
    email: readEmail(body),
    password: readNewPassword(body),
  };
};

exports.validateSignIn = (input) => {
  const body = asObject(input);
  return {
    email: readEmail(body),
    password: readString(body, "password", { max: 200, trim: false }),
  };
};

exports.validateForgotPassword = (input) => ({ email: readEmail(asObject(input)) });

exports.validateResetPassword = (input) => {
  const body = asObject(input);
  if (typeof body.token !== "string" || !RESET_TOKEN_PATTERN.test(body.token)) {
    throw new HttpError(400, "This reset link is invalid or has expired");
  }
  return { token: body.token, password: readNewPassword(body) };
};

// Whitelists the fields a client may set. userId is never read from the body; it
// always comes from the verified session (prevents mass assignment).
// For a full create, the category defaults to "Other" and must match the type.
// For a partial update, cross-field rules (category vs type) are checked against the
// stored document by the schema validator on save().
exports.validateTransaction = (input, { partial = false } = {}) => {
  const body = asObject(input);
  const has = (field) => !partial || body[field] !== undefined;
  const result = {};
  if (has("description")) result.description = readString(body, "description", { max: 100 });
  if (has("amount")) result.amountPaise = readAmountPaise(body);
  if (has("type")) result.type = readType(body);
  if (body.category !== undefined) {
    if (typeof body.category !== "string" || !ALL_CATEGORIES.includes(body.category)) {
      throw new HttpError(400, "category is not a valid category");
    }
    result.category = body.category;
  } else if (!partial) {
    result.category = "Other";
  }
  if (!partial && result.category && !isValidCategory(result.type, result.category)) {
    throw new HttpError(400, `"${result.category}" is not a valid category for ${result.type}`);
  }
  if (body.occurredAt !== undefined) result.occurredAt = readOccurredAt(body);
  if (partial && Object.keys(result).length === 0) {
    throw new HttpError(400, "Provide at least one of: description, amount, type, category, occurredAt");
  }
  return result;
};

// Filters shared by list, export: type, category, free-text search, date range.
function readFilters(query) {
  const filters = {};
  if (query.type !== undefined && query.type !== "All") {
    if (!TRANSACTION_TYPES.includes(query.type)) {
      throw new HttpError(400, `type must be All, ${TRANSACTION_TYPES.join(" or ")}`);
    }
    filters.type = query.type;
  }
  if (query.category !== undefined && query.category !== "All") {
    if (!ALL_CATEGORIES.includes(query.category)) throw new HttpError(400, "category is not a valid category");
    filters.category = query.category;
  }
  if (query.q !== undefined) {
    if (typeof query.q !== "string" || query.q.length > 100) throw new HttpError(400, "q must be text (max 100 chars)");
    if (query.q.trim()) filters.q = query.q.trim();
  }
  if (query.from !== undefined) filters.from = readDate(query.from, "from");
  if (query.to !== undefined) filters.to = readDate(query.to, "to");
  if (filters.from && filters.to && filters.from > filters.to) throw new HttpError(400, "from must be before to");
  return filters;
}

exports.validateListQuery = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 5 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) throw new HttpError(400, "page must be a positive integer");
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new HttpError(400, "limit must be between 1 and 50");
  return { page, limit, ...readFilters(query) };
};

exports.validateExportQuery = (query) => readFilters(query);

exports.validateStatsQuery = (query) => {
  const months = query.months === undefined ? 6 : Number(query.months);
  if (!Number.isInteger(months) || months < 1 || months > 24) throw new HttpError(400, "months must be between 1 and 24");
  const timeZone = query.tz === undefined ? "UTC" : query.tz;
  try {
    if (typeof timeZone !== "string") throw new Error();
    new Intl.DateTimeFormat("en-US", { timeZone }); // throws RangeError for unknown zones
  } catch {
    throw new HttpError(400, "tz must be a valid IANA time zone, e.g. Asia/Kolkata");
  }
  return { months, timeZone };
};

exports.assertObjectId = (id) => {
  if (typeof id !== "string" || !OBJECT_ID_PATTERN.test(id)) {
    throw new HttpError(400, "Invalid transaction id");
  }
};
