"use client";
import { useState } from "react";
import { useTransactions } from "../Context/ExpenseContext";
import { getErrorMessage } from "../lib/api";
import { localNoon, toDateInputValue } from "../lib/format";

const emptyFields = () => ({ description: "", amount: "", type: "Income", category: "Other", date: toDateInputValue() });

const fieldsFrom = (transaction) =>
  transaction
    ? {
        description: transaction.description,
        amount: String(transaction.amount),
        type: transaction.type,
        category: transaction.category || "Other",
        date: toDateInputValue(transaction.occurredAt),
      }
    : emptyFields();

// One form, two modes: "add" when editingTransaction is null, "update" otherwise.
export default function ExpenseForm({ editingTransaction, onFinishEditing }) {
  const { createTransaction, updateTransaction, meta } = useTransactions();
  const isEditing = Boolean(editingTransaction);
  // Initial state comes from props; the parent's `key` prop resets it on a new edit.
  const [fields, setFields] = useState(() => fieldsFrom(editingTransaction));
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const today = toDateInputValue();
  const categoryOptions = meta.categories[fields.type] || ["Other"];

  const updateField = (field) => (e) => setFields((prev) => ({ ...prev, [field]: e.target.value }));

  // Each type has its own categories; keep the choice only if it still applies.
  const updateType = (e) => {
    const type = e.target.value;
    setFields((prev) => ({
      ...prev,
      type,
      category: (meta.categories[type] || []).includes(prev.category) ? prev.category : "Other",
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const description = fields.description.trim();
    const amount = Number(fields.amount);
    if (!description) return setError("Please enter a description.");
    if (!Number.isFinite(amount) || amount <= 0) return setError("Amount must be a number greater than 0.");
    if (!fields.date) return setError("Please pick a date.");
    if (fields.date > today) return setError("The date cannot be in the future.");

    // Only the editable fields are sent; userId comes from the session on the server.
    const payload = { description, amount, type: fields.type, category: fields.category };
    // Date handling: "today" on a new transaction -> let the server stamp the exact time.
    // Any other day -> local noon, so the day never shifts when viewed in another time zone.
    // When editing, the date is only sent if the user actually changed it.
    const originalDate = isEditing ? toDateInputValue(editingTransaction.occurredAt) : today;
    if (fields.date !== originalDate) payload.occurredAt = localNoon(fields.date).toISOString();

    setSubmitting(true);
    try {
      if (isEditing) {
        await updateTransaction(editingTransaction._id, payload);
        onFinishEditing(); // remounts this form in "add" mode with empty fields
      } else {
        await createTransaction(payload);
        setFields(emptyFields());
        setSubmitting(false);
      }
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <div className="FormContinaer">
      <h3>{isEditing ? "UPDATE TRANSACTION" : "ADD TRANSACTION"}</h3>

      {error && <div className="alert alert-danger py-2 w-100" role="alert">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="mb-3 w-100">
          <label htmlFor="description" className="form-label">Description</label>
          <input
            type="text"
            id="description"
            name="description"
            autoComplete="off"
            maxLength={100}
            required
            value={fields.description}
            onChange={updateField("description")}
            disabled={submitting} /* typing during a save would be wiped by the reset */
            className="form-control"
          />
        </div>

        <div className="mb-3 w-100">
          <label htmlFor="amount" className="form-label">Amount (₹)</label>
          <input
            type="number"
            id="amount"
            name="amount"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            autoComplete="off"
            required
            value={fields.amount}
            onChange={updateField("amount")}
            disabled={submitting}
            className="form-control"
          />
        </div>

        <div className="form-row w-100">
          <div className="mb-3">
            <label htmlFor="type" className="form-label">Type</label>
            <select id="type" name="type" value={fields.type} onChange={updateType} disabled={submitting} className="form-select">
              {meta.types.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label htmlFor="category" className="form-label">Category</label>
            <select id="category" name="category" value={fields.category} onChange={updateField("category")} disabled={submitting} className="form-select">
              {categoryOptions.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-3 w-100">
          <label htmlFor="date" className="form-label">Date</label>
          <input
            type="date"
            id="date"
            name="date"
            required
            max={today}
            value={fields.date}
            onChange={updateField("date")}
            disabled={submitting}
            className="form-control"
          />
        </div>

        <div className="btn-group-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Saving…" : isEditing ? "Save Changes" : "Add Transaction"}
          </button>
          {isEditing && (
            <button type="button" className="btn btn-secondary" onClick={onFinishEditing} disabled={submitting}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
