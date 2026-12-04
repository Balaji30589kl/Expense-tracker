// Shared test setup: an in-memory MongoDB plus helpers for signed-in agents.
// Each test FILE runs in its own process (node --test), so env vars set at the top
// of a file before requiring this helper only affect that file.
const request = require("supertest");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { connectDB, disconnectDB } = require("../config/db");
const { createApp } = require("../app");

function useTestServer({ before, after }) {
  const ctx = {};
  before(async () => {
    ctx.mongo = await MongoMemoryServer.create();
    await connectDB(ctx.mongo.getUri());
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));
    ctx.app = createApp();
  });
  after(async () => {
    await disconnectDB();
    await ctx.mongo.stop();
  });
  return ctx;
}

// Creates an account and returns a supertest agent that keeps the session cookies.
async function signedInAgent(app, email, password = "secret123") {
  const agent = request.agent(app);
  await agent.post("/api/auth/signup").send({ username: email.split("@")[0], email, password }).expect(201);
  await agent.post("/api/auth/signin").send({ email, password }).expect(200);
  return agent;
}

// Reads a cookie's value (and attributes) from a response's Set-Cookie headers.
function getCookie(res, name) {
  const header = (res.headers["set-cookie"] || []).find((c) => c.startsWith(`${name}=`));
  if (!header) return undefined;
  return { value: decodeURIComponent(header.split(";")[0].slice(name.length + 1)), header };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = { useTestServer, signedInAgent, getCookie, sleep };
