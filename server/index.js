// Entry point: load configuration, connect to MongoDB, then start the HTTP server.
require("dotenv").config();
const config = require("./config/config");
const { connectDB, disconnectDB } = require("./config/db");
const { createApp } = require("./app");
const { runMigrations } = require("./migrations");

async function start() {
  config.assertValid(); // fail fast on missing/weak configuration
  await connectDB(config.mongoUrl); // only accept traffic once the database is reachable
  await runMigrations(); // idempotent data upgrades (e.g. rupees -> integer paise)

  const server = createApp().listen(config.port, () => {
    console.log(`Server started on port ${config.port}`);
  });

  // Graceful shutdown: stop accepting connections, finish in-flight requests,
  // then close the database connection.
  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err.message);
  process.exit(1); // let the process manager restart us instead of running half-broken
});
