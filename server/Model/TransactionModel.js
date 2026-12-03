const mongoose = require("mongoose");
const { TRANSACTION_TYPES, isValidCategory } = require("./categories");

const transactionSchema = new mongoose.Schema(
  {
    // Kept as a String (not ObjectId) so existing documents, which store the user id
    // as a string, continue to match queries without a data migration.
    userId: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 100 },
    // Money is stored as an INTEGER number of paise (1 rupee = 100 paise). Binary
    // floating point can't represent most decimal fractions exactly (0.1 + 0.2 !==
    // 0.3); integers can, so sums and totals are always exact. The API converts to
    // rupees at the boundary (see toApi below).
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      max: 1e11, // ₹1,00,00,00,000
      validate: { validator: Number.isInteger, message: "amountPaise must be an integer" },
    },
    type: { type: String, required: true, enum: TRANSACTION_TYPES },
    category: {
      type: String,
      required: true,
      default: "Other",
      validate: {
        // Runs on save(): the category must belong to the transaction's type.
        validator(category) {
          return isValidCategory(this.type, category);
        },
        message: (props) => `"${props.value}" is not a valid category for this type`,
      },
    },
    // When the money actually moved (chosen by the user; defaults to now).
    // Separate from createdAt, which is when the record was entered.
    occurredAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

// Supports the hot queries: "my transactions, newest first", the same filtered by
// type, and per-category aggregation for the charts.
transactionSchema.index({ userId: 1, occurredAt: -1, _id: -1 });
transactionSchema.index({ userId: 1, type: 1, occurredAt: -1 });
transactionSchema.index({ userId: 1, category: 1, occurredAt: -1 });

// The public shape of a transaction. userId is internal and never sent back.
function toApi(doc) {
  return {
    _id: String(doc._id),
    description: doc.description,
    amount: doc.amountPaise / 100,
    type: doc.type,
    category: doc.category,
    occurredAt: doc.occurredAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

const TransactionModel = mongoose.model("Expenses", transactionSchema);

module.exports = TransactionModel;
module.exports.TRANSACTION_TYPES = TRANSACTION_TYPES;
module.exports.toApi = toApi;
