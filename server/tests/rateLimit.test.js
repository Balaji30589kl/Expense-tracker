// Rate limiting on the auth routes. Runs in its own process (node --test isolates
// files), so it can use a tiny limit without affecting the other tests.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256-signing";
process.env.BCRYPT_ROUNDS = "4";
process.env.AUTH_RATE_LIMIT = "3";
process.env.RESET_RATE_LIMIT = "2";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { connectDB, disconnectDB } = require("../config/db");
const { createApp } = require("../app");

let mongo;
let app;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri());
  app = createApp();
});

after(async () => {
  await disconnectDB();
  await mongo.stop();
});

test("successful sign-ins are not counted; repeated failures get 429", async () => {
  await request(app).post("/api/auth/signup").send({ username: "rl", email: "rl@x.com", password: "secret123" }).expect(201);

  // Many successful logins never trip the limiter.
  for (let i = 0; i < 5; i++) {
    await request(app).post("/api/auth/signin").send({ email: "rl@x.com", password: "secret123" }).expect(200);
  }

  // Failed attempts are counted: 3 allowed, the 4th is rejected.
  for (let i = 0; i < 3; i++) {
    await request(app).post("/api/auth/signin").send({ email: "rl@x.com", password: "wrong-pass" }).expect(401);
  }
  const blocked = await request(app).post("/api/auth/signin").send({ email: "rl@x.com", password: "wrong-pass" }).expect(429);
  assert.match(blocked.body.error, /Too many attempts/);
});

test("forgot-password is limited per IP even though it always answers 200", async () => {
  for (let i = 0; i < 2; i++) {
    await request(app).post("/api/auth/forgot-password").send({ email: "rl@x.com" }).expect(200);
  }
  const blocked = await request(app).post("/api/auth/forgot-password").send({ email: "rl@x.com" }).expect(429);
  assert.match(blocked.body.error, /Too many reset requests/);
});
