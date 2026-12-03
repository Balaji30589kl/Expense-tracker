const mongoose = require("mongoose");

// One document per issued refresh token. Only a SHA-256 HASH of the token is stored,
// so a database leak does not hand out working sessions. Tokens issued from the same
// sign-in share a `family`; rotation marks the old token revoked and links it to its
// replacement, which is what makes reuse (theft) detectable.
const refreshTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: null },
  },
  { timestamps: true }
);

// TTL index: MongoDB deletes each document automatically once expiresAt passes.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("RefreshToken", refreshTokenSchema);
