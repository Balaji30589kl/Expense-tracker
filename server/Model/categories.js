// Single source of truth for transaction types and categories. The client reads
// these from GET /api/meta instead of keeping its own copy.
const TRANSACTION_TYPES = ["Income", "Expense"];

const CATEGORIES = {
  Income: ["Salary", "Freelance", "Business", "Investment", "Gift", "Other"],
  Expense: ["Food", "Rent", "Transport", "Shopping", "Bills", "Health", "Entertainment", "Education", "Travel", "Other"],
};

const ALL_CATEGORIES = [...new Set([...CATEGORIES.Income, ...CATEGORIES.Expense])];

const isValidCategory = (type, category) => Boolean(CATEGORIES[type]?.includes(category));

module.exports = { TRANSACTION_TYPES, CATEGORIES, ALL_CATEGORIES, isValidCategory };
