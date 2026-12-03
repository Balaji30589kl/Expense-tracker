// Integration tests for the REST API. They run the real Express app against a
// throwaway in-memory MongoDB, so no external database is needed.
// Run with: npm test
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256-signing";
process.env.BCRYPT_ROUNDS = "4"; // fast hashing in tests only
process.env.AUTH_RATE_LIMIT = "1000";

const { test, before, after, describe } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const User = require("../Model/UserModel");
const { useTestServer, signedInAgent: makeAgent, getCookie } = require("./helpers");

const ctx = useTestServer({ before, after });
const signedInAgent = (email, password) => makeAgent(ctx.app, email, password);

describe("health and error handling", () => {
  test("GET /api/health reports database status", async () => {
    const res = await request(ctx.app).get("/api/health").expect(200);
    assert.deepEqual(res.body, { status: "ok", db: "connected" });
  });

  test("unknown routes return a JSON 404", async () => {
    const res = await request(ctx.app).get("/api/nope").expect(404);
    assert.match(res.body.error, /Route not found/);
  });

  test("malformed JSON returns 400, not 500", async () => {
    const res = await request(ctx.app)
      .post("/api/auth/signin")
      .set("Content-Type", "application/json")
      .send('{"email": ')
      .expect(400);
    assert.equal(res.body.error, "Request body is not valid JSON");
  });

  test("security headers are set by helmet", async () => {
    const res = await request(ctx.app).get("/api/health");
    assert.equal(res.headers["x-powered-by"], undefined);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });
});

describe("authentication", () => {
  test("sign-up validates input", async () => {
    await request(ctx.app).post("/api/auth/signup").send({}).expect(400);
    await request(ctx.app).post("/api/auth/signup").send({ username: "a", email: "bad", password: "secret123" }).expect(400);
    const res = await request(ctx.app).post("/api/auth/signup").send({ username: "a", email: "a@x.com", password: "123" }).expect(400);
    assert.match(res.body.error, /at least 6/);
  });

  test("sign-up stores a bcrypt hash, never the plain password", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "hash", email: "hash@x.com", password: "secret123" }).expect(201);
    const stored = await User.findOne({ Email: "hash@x.com" }).select("+Password").lean();
    assert.notEqual(stored.Password, "secret123");
    assert.match(stored.Password, /^\$2[aby]\$/);
  });

  test("duplicate emails are rejected case-insensitively with 409", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "d", email: "dup@x.com", password: "secret123" }).expect(201);
    await request(ctx.app).post("/api/auth/signup").send({ username: "d", email: "DUP@x.com", password: "secret123" }).expect(409);
  });

  test("wrong password and unknown email both return the same 401", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "w", email: "w@x.com", password: "secret123" }).expect(201);
    const wrong = await request(ctx.app).post("/api/auth/signin").send({ email: "w@x.com", password: "nope123" }).expect(401);
    const unknown = await request(ctx.app).post("/api/auth/signin").send({ email: "ghost@x.com", password: "nope123" }).expect(401);
    assert.equal(wrong.body.error, unknown.body.error);
  });

  test("NoSQL injection payload cannot bypass login", async () => {
    const res = await request(ctx.app)
      .post("/api/auth/signin")
      .send({ email: { $ne: null }, password: { $ne: null } })
      .expect(400);
    assert.equal(res.headers["set-cookie"], undefined);
  });

  test("sign-in sets an httpOnly cookie and /me restores the session", async () => {
    await request(ctx.app).post("/api/auth/signup").send({ username: "me", email: "me@x.com", password: "secret123" }).expect(201);
    const agent = request.agent(ctx.app);
    const res = await agent.post("/api/auth/signin").send({ email: "ME@x.com", password: "secret123" }).expect(200);
    assert.match(getCookie(res, "et_session").header, /HttpOnly/);
    assert.match(getCookie(res, "et_refresh").header, /HttpOnly/);
    assert.match(getCookie(res, "et_refresh").header, /Path=\/api\/auth/); // refresh token is only sent to /api/auth
    assert.equal(res.body.user.username, "me");
    assert.equal(res.body.user.Password, undefined);

    const me = await agent.get("/api/auth/me").expect(200);
    assert.equal(me.body.user.email, "me@x.com");

    await agent.post("/api/auth/signout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });

  test("a tampered or missing session cookie is rejected", async () => {
    await request(ctx.app).get("/api/auth/me").expect(401);
    await request(ctx.app).get("/api/auth/me").set("Cookie", "et_session=not.a.jwt").expect(401);
  });

  test("legacy plaintext passwords still work and are upgraded to bcrypt", async () => {
    await User.collection.insertOne({ Username: "old", Email: "old@x.com", Password: "plain123" });
    await request(ctx.app).post("/api/auth/signin").send({ email: "old@x.com", password: "plain123" }).expect(200);
    const stored = await User.findOne({ Email: "old@x.com" }).select("+Password").lean();
    assert.match(stored.Password, /^\$2[aby]\$/);
    // and the upgraded hash keeps working
    await request(ctx.app).post("/api/auth/signin").send({ email: "old@x.com", password: "plain123" }).expect(200);
  });
});

describe("transactions", () => {
  test("all transaction routes require authentication", async () => {
    await request(ctx.app).get("/api/transactions").expect(401);
    await request(ctx.app).post("/api/transactions").send({ description: "x", amount: 1, type: "Income" }).expect(401);
  });

  test("create validates input and ignores a client-supplied userId", async () => {
    const agent = await signedInAgent("create@x.com");
    await agent.post("/api/transactions").send({ description: "x", amount: 10, type: "Banana" }).expect(400);
    await agent.post("/api/transactions").send({ description: "x", amount: -5, type: "Income" }).expect(400);
    await agent.post("/api/transactions").send({ description: "", amount: 5, type: "Income" }).expect(400);
    await agent.post("/api/transactions").send({ description: "x", amount: "abc", type: "Income" }).expect(400);

    const res = await agent
      .post("/api/transactions")
      .send({ description: " Salary ", amount: "1500.456", type: "Income", userId: "someone-else" })
      .expect(201);
    assert.equal(res.body.description, "Salary");
    assert.equal(res.body.amount, 1500.46);
    assert.equal(res.body.userId, undefined); // never exposed by the API
    assert.equal(res.body.category, "Other"); // default category
  });

  test("list is paginated on the server, newest first across ALL pages", async () => {
    const agent = await signedInAgent("page@x.com");
    for (let i = 1; i <= 7; i++) {
      await agent.post("/api/transactions").send({ description: `t${i}`, amount: i, type: i % 2 ? "Income" : "Expense" }).expect(201);
    }
    const page1 = await agent.get("/api/transactions?page=1&limit=5").expect(200);
    assert.equal(page1.body.total, 7);
    assert.equal(page1.body.pages, 2);
    assert.deepEqual(page1.body.items.map((t) => t.description), ["t7", "t6", "t5", "t4", "t3"]);

    const page2 = await agent.get("/api/transactions?page=2&limit=5").expect(200);
    assert.deepEqual(page2.body.items.map((t) => t.description), ["t2", "t1"]);

    // A page past the end is clamped to the last page instead of returning nothing.
    const clamped = await agent.get("/api/transactions?page=9&limit=5").expect(200);
    assert.equal(clamped.body.page, 2);

    await agent.get("/api/transactions?page=0").expect(400);
    await agent.get("/api/transactions?type=Banana").expect(400);
  });

  test("type filter is applied in the database; summary ignores the filter", async () => {
    const agent = await signedInAgent("filter@x.com");
    await agent.post("/api/transactions").send({ description: "salary", amount: 1000, type: "Income" });
    await agent.post("/api/transactions").send({ description: "rent", amount: 400.5, type: "Expense" });
    await agent.post("/api/transactions").send({ description: "food", amount: 99.25, type: "Expense" });

    const income = await agent.get("/api/transactions?type=Income").expect(200);
    assert.deepEqual(income.body.items.map((t) => t.type), ["Income"]);

    const summary = await agent.get("/api/transactions/summary").expect(200);
    assert.deepEqual(summary.body, { income: 1000, expense: 499.75, balance: 500.25, count: 3 });
  });

  test("update is partial, validated, and keeps the original createdAt", async () => {
    const agent = await signedInAgent("update@x.com");
    const { body: created } = await agent.post("/api/transactions").send({ description: "old", amount: 5, type: "Expense" });

    const { body: updated } = await agent.patch(`/api/transactions/${created._id}`).send({ amount: 7.5 }).expect(200);
    assert.equal(updated.amount, 7.5);
    assert.equal(updated.description, "old");
    assert.equal(updated.createdAt, created.createdAt);

    await agent.patch(`/api/transactions/${created._id}`).send({ type: "Banana" }).expect(400);
    await agent.patch(`/api/transactions/${created._id}`).send({}).expect(400);
    await agent.patch("/api/transactions/not-an-id").send({ amount: 1 }).expect(400);
  });

  test("users cannot read, update or delete each other's transactions", async () => {
    const alice = await signedInAgent("alice@x.com");
    const bob = await signedInAgent("bob@x.com");
    const { body: secret } = await alice.post("/api/transactions").send({ description: "alice only", amount: 50, type: "Income" });

    const bobList = await bob.get("/api/transactions").expect(200);
    assert.equal(bobList.body.total, 0);
    await bob.patch(`/api/transactions/${secret._id}`).send({ amount: 1 }).expect(404);
    await bob.delete(`/api/transactions/${secret._id}`).expect(404);

    const aliceList = await alice.get("/api/transactions").expect(200);
    assert.equal(aliceList.body.items[0].amount, 50);
  });

  test("delete returns 204, then 404 for the same id", async () => {
    const agent = await signedInAgent("delete@x.com");
    const { body: created } = await agent.post("/api/transactions").send({ description: "bye", amount: 1, type: "Income" });
    await agent.delete(`/api/transactions/${created._id}`).expect(204);
    await agent.delete(`/api/transactions/${created._id}`).expect(404);
  });
});
