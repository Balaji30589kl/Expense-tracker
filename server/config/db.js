const mongoose = require("mongoose");

// Defence in depth against NoSQL injection: if a filter value is an object that
// contains query operators (e.g. { "$ne": null }), Mongoose wraps it in $eq so it is
// treated as a literal value instead of an operator.
mongoose.set("sanitizeFilter", true);
// Reject filter keys that are not in the schema instead of silently ignoring them.
mongoose.set("strictQuery", true);

// Connect to MongoDB. Throws on failure so the caller can decide to exit,
// instead of leaving a server running that cannot reach its database.
exports.connectDB = async (mongoUrl) => {
  await mongoose.connect(mongoUrl, { serverSelectionTimeoutMS: 10000 });
  console.log("MongoDB connected successfully!");
};

exports.disconnectDB = () => mongoose.disconnect();
