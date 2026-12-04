// Idempotent data migrations, run on every startup (after connecting, before
// serving traffic). Each step only touches documents that still need it, so running
// it again is a no-op. They use the raw collection (not Mongoose documents) so that
// aggregation-pipeline updates can compute new fields from existing ones server-side.
const Transaction = require("../Model/TransactionModel");

const steps = [
  {
    name: "amount (rupees, float) -> amountPaise (integer)",
    filter: { amountPaise: { $exists: false }, amount: { $type: "number" } },
    update: [
      { $set: { amountPaise: { $round: [{ $multiply: ["$amount", 100] }, 0] } } },
      { $unset: "amount" },
    ],
  },
  {
    name: "occurredAt from createdAt",
    filter: { occurredAt: { $exists: false } },
    update: [{ $set: { occurredAt: { $ifNull: ["$createdAt", "$$NOW"] } } }],
  },
  {
    name: "default category",
    filter: { category: { $exists: false } },
    update: [{ $set: { category: "Other" } }],
  },
];

async function runMigrations({ log = console.log } = {}) {
  const results = {};
  for (const step of steps) {
    const { modifiedCount } = await Transaction.collection.updateMany(step.filter, step.update);
    results[step.name] = modifiedCount;
    if (modifiedCount) log(`[migration] ${step.name}: ${modifiedCount} document(s) updated`);
  }
  return results;
}

module.exports = { runMigrations };
