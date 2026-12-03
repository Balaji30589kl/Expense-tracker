const express = require("express");
const requireAuth = require("../middleware/requireAuth");
const asyncHandler = require("../utils/asyncHandler");
const tx = require("../Controllers/TransactionController");

const transactionRouter = express.Router();

// Every transaction route requires a signed-in user.
transactionRouter.use(requireAuth);

// RESTful resource design: nouns in the URL, HTTP verbs for the action.
// Fixed paths (/summary, /stats, /export) are declared before the "/:id" routes.
transactionRouter.get("/", asyncHandler(tx.list));
transactionRouter.get("/summary", asyncHandler(tx.summary));
transactionRouter.get("/stats", asyncHandler(tx.stats));
transactionRouter.get("/export", asyncHandler(tx.exportCsv));
transactionRouter.post("/", asyncHandler(tx.create));
transactionRouter.patch("/:id", asyncHandler(tx.update));
transactionRouter.delete("/:id", asyncHandler(tx.remove));

module.exports = transactionRouter;
