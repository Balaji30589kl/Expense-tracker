const mongoose = require("mongoose");
const Transaction = require("../Model/TransactionModel");
const { toApi } = require("../Model/TransactionModel");
const HttpError = require("../utils/HttpError");
const { toCsv } = require("../utils/csv");
const {
  validateTransaction,
  validateListQuery,
  validateExportQuery,
  validateStatsQuery,
  assertObjectId,
} = require("../utils/validators");

// Every query below is scoped by `userId: req.userId`, which comes from the verified
// session cookie (see middleware/requireAuth.js). A user can therefore only ever see
// or change their own transactions. Asking for someone else's id returns 404, so the
// API does not even reveal that the record exists.

const paiseToRupees = (paise) => Math.round(paise) / 100;
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NEWEST_FIRST = { occurredAt: -1, _id: -1 };

// Builds the MongoDB filter from validated filters. Operators we create ourselves
// are wrapped in mongoose.trusted() so the global sanitizeFilter leaves them alone
// (it only exists to neutralise operators smuggled in through user input).
function buildFilter(userId, { type, category, q, from, to }) {
  const filter = { userId };
  if (type) filter.type = type;
  if (category) filter.category = category;
  // User text is regex-ESCAPED, so "a.b" or "(" match literally (no ReDoS/injection).
  if (q) filter.description = mongoose.trusted({ $regex: escapeRegex(q), $options: "i" });
  if (from || to) {
    const range = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    filter.occurredAt = mongoose.trusted(range);
  }
  return filter;
}

// GET /api/transactions?type&category&q&from&to&page&limit
exports.list = async (req, res) => {
  const { page, limit, ...filters } = validateListQuery(req.query);
  const filter = buildFilter(req.userId, filters);

  const total = await Transaction.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / limit));
  // If the requested page no longer exists (e.g. its last item was just deleted),
  // return the last page that does instead of an empty one.
  const currentPage = Math.min(page, pages);

  const items = await Transaction.find(filter)
    .sort(NEWEST_FIRST) // _id breaks ties deterministically
    .skip((currentPage - 1) * limit)
    .limit(limit)
    .lean();

  res.json({ items: items.map(toApi), total, page: currentPage, pages, limit });
};

// GET /api/transactions/summary - all-time totals, independent of filters and page.
exports.summary = async (req, res) => {
  const rows = await Transaction.aggregate([
    { $match: { userId: req.userId } },
    { $group: { _id: "$type", totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
  ]);
  // Sums are done in integer paise, so they are exact (no floating-point drift).
  const paiseFor = (type) => rows.find((row) => row._id === type)?.totalPaise || 0;
  const incomePaise = paiseFor("Income");
  const expensePaise = paiseFor("Expense");
  res.json({
    income: paiseToRupees(incomePaise),
    expense: paiseToRupees(expensePaise),
    balance: paiseToRupees(incomePaise - expensePaise),
    count: rows.reduce((sum, row) => sum + row.count, 0),
  });
};

// Start of the month, `monthsBack` months before now, in the given time zone (as UTC Date).
function startOfMonthsAgo(monthsBack, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric" }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year").value);
  const month = Number(parts.find((p) => p.type === "month").value) - 1 - monthsBack;
  // Find the UTC instant of local midnight on the 1st: start from UTC midnight and
  // correct by the zone's offset at that moment.
  const utcGuess = new Date(Date.UTC(year, month, 1));
  const local = new Date(utcGuess.toLocaleString("en-US", { timeZone }));
  const utc = new Date(utcGuess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(utcGuess.getTime() - (local - utc));
}

function monthKeys(months, timeZone) {
  const keys = [];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" });
  for (let i = months - 1; i >= 0; i--) {
    const d = startOfMonthsAgo(i, timeZone);
    keys.push(fmt.format(new Date(d.getTime() + 12 * 3600 * 1000)).slice(0, 7)); // "YYYY-MM"
  }
  return keys;
}

// GET /api/transactions/stats?months=6&tz=Asia/Kolkata
// Monthly income vs expense (missing months filled with 0) and expenses by category,
// both over the same window, grouped in the user's own time zone.
exports.stats = async (req, res) => {
  const { months, timeZone } = validateStatsQuery(req.query);
  const since = startOfMonthsAgo(months - 1, timeZone);
  const match = { $match: { userId: req.userId, occurredAt: { $gte: since } } };

  const [monthlyRows, categoryRows] = await Promise.all([
    Transaction.aggregate([
      match,
      {
        $group: {
          _id: { month: { $dateToString: { format: "%Y-%m", date: "$occurredAt", timezone: timeZone } }, type: "$type" },
          totalPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    Transaction.aggregate([
      match,
      { $match: { type: "Expense" } },
      { $group: { _id: "$category", totalPaise: { $sum: "$amountPaise" } } },
      { $sort: { totalPaise: -1 } },
    ]),
  ]);

  const monthly = monthKeys(months, timeZone).map((month) => {
    const sum = (type) => monthlyRows.find((r) => r._id.month === month && r._id.type === type)?.totalPaise || 0;
    return { month, income: paiseToRupees(sum("Income")), expense: paiseToRupees(sum("Expense")) };
  });
  const expenseByCategory = categoryRows.map((r) => ({ category: r._id, total: paiseToRupees(r.totalPaise) }));

  res.json({ months, timeZone, monthly, expenseByCategory });
};

// GET /api/transactions/export?type&category&q&from&to  -> CSV download
exports.exportCsv = async (req, res) => {
  const filters = validateExportQuery(req.query);
  const rows = await Transaction.find(buildFilter(req.userId, filters)).sort(NEWEST_FIRST).limit(50000).lean();

  const csv = toCsv(
    ["Date", "Description", "Category", "Type", "Amount (INR)"],
    rows.map((t) => [t.occurredAt.toISOString(), t.description, t.category, t.type, (t.amountPaise / 100).toFixed(2)])
  );
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="transactions-${stamp}.csv"`);
  res.send(csv);
};

// POST /api/transactions
exports.create = async (req, res) => {
  const data = validateTransaction(req.body);
  const created = await Transaction.create({ ...data, userId: req.userId });
  res.status(201).json(toApi(created));
};

// PATCH /api/transactions/:id - partial update.
// Load -> apply -> save(), so schema validators run against the MERGED document
// (e.g. a new type with the old category is rejected). createdAt never changes.
exports.update = async (req, res) => {
  assertObjectId(req.params.id);
  const changes = validateTransaction(req.body, { partial: true });

  const doc = await Transaction.findOne({ _id: req.params.id, userId: req.userId });
  if (!doc) throw new HttpError(404, "Transaction not found");
  doc.set(changes);
  await doc.save();
  res.json(toApi(doc));
};

// DELETE /api/transactions/:id
exports.remove = async (req, res) => {
  assertObjectId(req.params.id);
  const deleted = await Transaction.findOneAndDelete({ _id: req.params.id, userId: req.userId });
  if (!deleted) throw new HttpError(404, "Transaction not found");
  res.status(204).end();
};
