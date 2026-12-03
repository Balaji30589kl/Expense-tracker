const mongoose = require("mongoose");

// Case-insensitive comparison for emails: "A@x.com" and "a@x.com" are the same account.
const EMAIL_COLLATION = { locale: "en", strength: 2 };

// Field names stay PascalCase (Username, Email, Password) because existing documents
// in the database already use them. The API layer exposes camelCase to clients, so
// the storage naming never leaks into the public contract.
const userSchema = new mongoose.Schema(
  {
    Username: { type: String, required: true, trim: true, maxlength: 50 },
    Email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    // Stores a bcrypt hash, never the plain password. `select: false` means the hash
    // is not loaded unless a query explicitly asks for it with .select("+Password").
    Password: { type: String, required: true, select: false },
    // Password reset: only the SHA-256 hash of the emailed token is stored, with an
    // expiry. Single use: both fields are cleared once the reset succeeds.
    passwordResetHash: { type: String, select: false, default: null },
    passwordResetExpires: { type: Date, select: false, default: null },
  },
  { timestamps: true }
);

// Enforce one account per email at the DATABASE level. An application-level
// "check then insert" alone has a race condition between two simultaneous sign-ups.
userSchema.index({ Email: 1 }, { unique: true, collation: EMAIL_COLLATION });

const UserModel = mongoose.model("ETrackerAuth", userSchema);

module.exports = UserModel;
module.exports.EMAIL_COLLATION = EMAIL_COLLATION;
