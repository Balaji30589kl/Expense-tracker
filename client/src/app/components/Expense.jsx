"use client";
import { useCallback, useState } from "react";
import ExpenseForm from "./ExpenseForm";
import Navigation from "./Navigation";
import TransactionList from "./TransactionList";
import Charts from "./Charts";
import FilterBar from "./FilterBar";
import { useTransactions } from "../Context/ExpenseContext";

// Dashboard container. Owns the one piece of UI state its children share:
// which transaction (if any) is being edited. Filter/page/data live in ExpenseContext.
export default function Expense() {
  const [editingTransaction, setEditingTransaction] = useState(null);
  const { error, clearError } = useTransactions();

  const stopEditing = useCallback(() => setEditingTransaction(null), []);

  // If the transaction being edited is deleted, leave edit mode.
  const handleDeleted = useCallback(
    (id) => setEditingTransaction((current) => (current?._id === id ? null : current)),
    []
  );

  return (
    <div className="Main p-2">
      <div className="formNavContainer">
        <Navigation />
        {/* `key` remounts the form whenever the edited transaction changes, which
            resets its internal state to that transaction's values (or to empty). */}
        <ExpenseForm
          key={editingTransaction?._id ?? "new"}
          editingTransaction={editingTransaction}
          onFinishEditing={stopEditing}
        />
      </div>
      <div className="transactionContainer">
        {error && (
          <div className="alert alert-danger alert-dismissible mb-0" role="alert">
            {error}
            <button type="button" className="btn-close" aria-label="Dismiss" onClick={clearError} />
          </div>
        )}
        <TransactionList
          onEdit={setEditingTransaction}
          onDeleted={handleDeleted}
          charts={<Charts />}
          filters={<FilterBar />}
        />
      </div>
    </div>
  );
}
