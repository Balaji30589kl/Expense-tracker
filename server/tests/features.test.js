// Categories, transaction dates, exact money (paise), search & filters, stats,
// CSV export, the meta endpoint and startup migrations.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256-signing";
process.env.BCRYPT_ROUNDS = "4";
process.env.AUTH_RATE_LIMIT = "1000";

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const Transaction = require("../Model/TransactionModel");
const { runMigrations } = require("../migrations");
const { useTestServer, signedInAgent } = require("./helpers");

const ctx = useTestServer({ before, after });
const daysAgo = (n) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString();

describe("meta", () => {
  test("GET /api/meta lists types and the categories for each type", async () => {
    const res = await request(ctx.app).get("/api/meta").expect(200);
    assert.deepEqual(res.body.types, ["Income", "Expense"]);
    assert.ok(res.body.categories.Expense.includes("Food"));
    assert.ok(res.body.categories.Income.includes("Salary"));
  });
});

describe("categories", () => {
  test("category must exist and belong to the transaction's type", async () => {
    const agent = await signedInAgent(ctx.app, "cat@x.com");
    const ok = await agent.post("/api/transactions").send({ description: "lunch", amount: 120, type: "Expense", category: "Food" }).expect(201);
    assert.equal(ok.body.category, "Food");

    await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Income", category: "Food" }).expect(400);
    await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Expense", category: "Bananas" }).expect(400);
    await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Expense", category: { $ne: 1 } }).expect(400);

    // Partial update is checked against the MERGED document: Food is not an Income category.
    await agent.patch(`/api/transactions/${ok.body._id}`).send({ type: "Income" }).expect(400);
    const fixed = await agent.patch(`/api/transactions/${ok.body._id}`).send({ type: "Income", category: "Gift" }).expect(200);
    assert.equal(fixed.body.category, "Gift");
  });

  test("list can be filtered by category", async () => {
    const agent = await signedInAgent(ctx.app, "catfilter@x.com");
    await agent.post("/api/transactions").send({ description: "bus", amount: 20, type: "Expense", category: "Transport" });
    await agent.post("/api/transactions").send({ description: "pizza", amount: 300, type: "Expense", category: "Food" });
    const res = await agent.get("/api/transactions?category=Food").expect(200);
    assert.deepEqual(res.body.items.map((t) => t.description), ["pizza"]);
    await agent.get("/api/transactions?category=Nope").expect(400);
  });
});

describe("transaction dates", () => {
  test("list is ordered by occurredAt (when it happened), not by creation time", async () => {
    const agent = await signedInAgent(ctx.app, "dates@x.com");
    await agent.post("/api/transactions").send({ description: "last week", amount: 1, type: "Expense", occurredAt: daysAgo(7) }).expect(201);
    await agent.post("/api/transactions").send({ description: "today", amount: 1, type: "Expense" }).expect(201);
    await agent.post("/api/transactions").send({ description: "yesterday", amount: 1, type: "Expense", occurredAt: daysAgo(1) }).expect(201);
    const res = await agent.get("/api/transactions").expect(200);
    assert.deepEqual(res.body.items.map((t) => t.description), ["today", "yesterday", "last week"]);
  });

  test("future and invalid dates are rejected; the date can be edited", async () => {
    const agent = await signedInAgent(ctx.app, "future@x.com");
    await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Expense", occurredAt: daysAgo(-3) }).expect(400);
    await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Expense", occurredAt: "not-a-date" }).expect(400);
    const { body } = await agent.post("/api/transactions").send({ description: "x", amount: 1, type: "Expense" }).expect(201);
    const when = daysAgo(10);
    const edited = await agent.patch(`/api/transactions/${body._id}`).send({ occurredAt: when }).expect(200);
    assert.equal(edited.body.occurredAt, when);
  });

  test("from/to filter by occurredAt and are validated", async () => {
    const agent = await signedInAgent(ctx.app, "range@x.com");
    await agent.post("/api/transactions").send({ description: "old", amount: 1, type: "Expense", occurredAt: daysAgo(40) });
    await agent.post("/api/transactions").send({ description: "recent", amount: 1, type: "Expense", occurredAt: daysAgo(5) });
    const res = await agent.get(`/api/transactions?from=${daysAgo(10)}&to=${daysAgo(0)}`).expect(200);
    assert.deepEqual(res.body.items.map((t) => t.description), ["recent"]);
    await agent.get(`/api/transactions?from=${daysAgo(1)}&to=${daysAgo(5)}`).expect(400);
    await agent.get("/api/transactions?from=garbage").expect(400);
  });
});

describe("money is stored as integer paise", () => {
  test("totals are exact: 0.10 + 0.20 = 0.30, and 1.005 rounds to 1.01", async () => {
    const agent = await signedInAgent(ctx.app, "paise@x.com");
    await agent.post("/api/transactions").send({ description: "a", amount: 0.1, type: "Income" });
    await agent.post("/api/transactions").send({ description: "b", amount: 0.2, type: "Income" });
    const summary = await agent.get("/api/transactions/summary").expect(200);
    assert.equal(summary.body.income, 0.3); // floats would give 0.30000000000000004

    const { body } = await agent.post("/api/transactions").send({ description: "c", amount: 1.005, type: "Expense" });
    assert.equal(body.amount, 1.01);
    const stored = await Transaction.findById(body._id).lean();
    assert.equal(stored.amountPaise, 101);
    assert.equal(stored.amount, undefined);
  });
});

describe("search", () => {
  test("search is case-insensitive and treats regex characters literally", async () => {
    const agent = await signedInAgent(ctx.app, "search@x.com");
    for (const description of ["Coffee beans", "coffee shop", "a.b test", "axb test", "(weird"]) {
      await agent.post("/api/transactions").send({ description, amount: 1, type: "Expense" });
    }
    const coffee = await agent.get("/api/transactions?q=COFFEE&limit=50").expect(200);
    assert.equal(coffee.body.total, 2);
    const dot = await agent.get(`/api/transactions?q=${encodeURIComponent("a.b")}`).expect(200);
    assert.deepEqual(dot.body.items.map((t) => t.description), ["a.b test"]);
    const paren = await agent.get(`/api/transactions?q=${encodeURIComponent("(")}`).expect(200);
    assert.equal(paren.body.total, 1);
    await agent.get(`/api/transactions?q=${"x".repeat(101)}`).expect(400);
    await agent.get("/api/transactions?q[$ne]=1").expect(400); // operator injection via query string
  });
});

describe("stats", () => {
  test("monthly totals are zero-filled and expenses are grouped by category", async () => {
    const agent = await signedInAgent(ctx.app, "stats@x.com");
    await agent.post("/api/transactions").send({ description: "pay", amount: 5000, type: "Income", category: "Salary" });
    await agent.post("/api/transactions").send({ description: "rent", amount: 2000, type: "Expense", category: "Rent" });
    await agent.post("/api/transactions").send({ description: "food", amount: 500.5, type: "Expense", category: "Food" });
    await agent.post("/api/transactions").send({ description: "ancient", amount: 99, type: "Expense", category: "Food", occurredAt: daysAgo(400) });

    const res = await agent.get("/api/transactions/stats?months=3&tz=Asia/Kolkata").expect(200);
    assert.equal(res.body.monthly.length, 3);
    assert.match(res.body.monthly[0].month, /^\d{4}-\d{2}$/);
    const current = res.body.monthly.at(-1);
    assert.deepEqual({ income: current.income, expense: current.expense }, { income: 5000, expense: 2500.5 });
    assert.deepEqual(res.body.monthly[0], { month: res.body.monthly[0].month, income: 0, expense: 0 });
    assert.deepEqual(res.body.expenseByCategory, [
      { category: "Rent", total: 2000 },
      { category: "Food", total: 500.5 }, // the 400-day-old expense is outside the window
    ]);
  });

  test("stats validate months and time zone, and are per-user", async () => {
    const agent = await signedInAgent(ctx.app, "stats2@x.com");
    await agent.get("/api/transactions/stats?months=0").expect(400);
    await agent.get("/api/transactions/stats?months=25").expect(400);
    await agent.get("/api/transactions/stats?tz=Mars/Base").expect(400);
    const res = await agent.get("/api/transactions/stats").expect(200);
    assert.equal(res.body.monthly.length, 6);
    assert.equal(res.body.timeZone, "UTC");
    assert.ok(res.body.monthly.every((m) => m.income === 0 && m.expense === 0));
    assert.deepEqual(res.body.expenseByCategory, []);
    await request(ctx.app).get("/api/transactions/stats").expect(401);
  });
});

describe("CSV export", () => {
  test("exports the user's (filtered) transactions as a safe CSV download", async () => {
    const agent = await signedInAgent(ctx.app, "csv@x.com");
    const other = await signedInAgent(ctx.app, "csv-other@x.com");
    await other.post("/api/transactions").send({ description: "not mine", amount: 1, type: "Income" });
    await agent.post("/api/transactions").send({ description: 'Dinner, "fancy"', amount: 1234.5, type: "Expense", category: "Food" });
    await agent.post("/api/transactions").send({ description: "=HYPERLINK(\"http://evil\")", amount: 1, type: "Income" });

    const res = await agent.get("/api/transactions/export").expect(200);
    assert.match(res.headers["content-type"], /^text\/csv/);
    assert.match(res.headers["content-disposition"], /attachment; filename="transactions-\d{4}-\d{2}-\d{2}\.csv"/);
    const text = res.text;
    assert.equal(text.charCodeAt(0), 0xfeff); // BOM so Excel reads UTF-8
    const lines = text.slice(1).trim().split("\r\n");
    assert.equal(lines[0], '"Date","Description","Category","Type","Amount (INR)"');
    assert.equal(lines.length, 3);
    assert.ok(lines.some((l) => l.includes('"Dinner, ""fancy""","Food","Expense","1234.50"')));
    assert.ok(lines.some((l) => l.includes(`"'=HYPERLINK(""http://evil"")"`))); // formula neutralised
    assert.ok(!text.includes("not mine"));

    const filtered = await agent.get("/api/transactions/export?type=Income").expect(200);
    assert.equal(filtered.text.trim().split("\r\n").length, 2);
    await request(ctx.app).get("/api/transactions/export").expect(401);
  });
});

describe("migrations", () => {
  test("legacy rupee amounts, missing dates and categories are upgraded idempotently", async () => {
    const createdAt = new Date("2024-03-15T10:00:00Z");
    const { insertedId } = await Transaction.collection.insertOne({
      userId: new mongoose.Types.ObjectId().toString(),
      description: "legacy",
      amount: 19.99,
      type: "Expense",
      createdAt,
      updatedAt: createdAt,
    });
    const quiet = () => {};
    const first = await runMigrations({ log: quiet });
    assert.ok(Object.values(first).every((n) => n >= 1));

    const doc = await Transaction.collection.findOne({ _id: insertedId });
    assert.equal(doc.amountPaise, 1999);
    assert.equal(doc.amount, undefined);
    assert.equal(doc.occurredAt.toISOString(), createdAt.toISOString());
    assert.equal(doc.category, "Other");

    const second = await runMigrations({ log: quiet });
    assert.ok(Object.values(second).every((n) => n === 0));
  });
});
