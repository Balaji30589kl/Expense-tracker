// Starts the real API backed by a throwaway in-memory MongoDB, for the end-to-end
// tests (e2e/). It seeds one "v1" account (plaintext password) with a v1-shaped
// transaction (float rupee amount, no date/category), so the tests can prove that
// the legacy-password upgrade and the startup migrations work in a real browser.
// Never use this for real data: everything is lost when the process exits.
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.NODE_ENV = process.env.NODE_ENV || "development";
process.env.JWT_SECRET = process.env.JWT_SECRET || "e2e-only-secret-e2e-only-secret-e2e-only";
process.env.BCRYPT_ROUNDS = process.env.BCRYPT_ROUNDS || "4";
process.env.AUTH_RATE_LIMIT = process.env.AUTH_RATE_LIMIT || "1000";
process.env.RESET_RATE_LIMIT = process.env.RESET_RATE_LIMIT || "1000";

async function seed(uri) {
  const conn = await mongoose.createConnection(uri).asPromise();
  const { insertedId } = await conn.collection("etrackerauths").insertOne({
    Username: "legacy",
    Email: "legacy@x.com",
    Password: "plain123",
  });
  const createdAt = new Date("2024-12-03T09:05:00Z");
  await conn.collection("expenses").insertOne({
    userId: String(insertedId),
    description: "Old v1 salary",
    amount: 5000,
    type: "Income",
    date: "3-12-2024",
    Time: "9-5",
    createdAt,
    updatedAt: createdAt,
  });
  await conn.close();
}

(async () => {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGO_URL = mongo.getUri();
  await seed(process.env.MONGO_URL);
  require("../index.js"); // connects, runs migrations, listens on PORT
  const stop = async () => {
    await mongo.stop();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
})().catch((err) => {
  console.error("e2e server failed to start:", err);
  process.exit(1);
});
