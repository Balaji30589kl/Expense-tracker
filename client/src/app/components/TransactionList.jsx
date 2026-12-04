"use client";
import { useCallback, useState } from "react";
import "./Transaction.css";
import TransactionItems from "./TransactionItems";
import Modal from "./Modal";
import { useAuth } from "../Context/AuthContext";
import { useTransactions } from "../Context/ExpenseContext";
import { getErrorMessage } from "../lib/api";
import { formatCurrency } from "../lib/format";

// Summary cards + the current page of transactions + pagination.
// Sorting, filtering and pagination are all done by the server, so this
// component only renders what it receives.
export default function TransactionList({ onEdit, onDeleted, charts, filters }) {
  const { user } = useAuth();
  const { items, total, page, pages, summary, loading, setPage, deleteTransaction } = useTransactions();

  // A single confirmation dialog for the whole list (instead of one per row).
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const closeModal = useCallback(() => {
    setPendingDelete(null);
    setDeleteError("");
  }, []);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteTransaction(pendingDelete._id);
      onDeleted(pendingDelete._id);
      closeModal();
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Could not delete the transaction."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="headercontainer">
        <div className="totals">
          <div className="total income shadow-lg">
            <h5 className="text-warning">Total Income</h5>
            <p>{formatCurrency(summary.income)}</p>
          </div>
          <div className="total expenses shadow-lg">
            <h5 className="text-danger">Total Expenses</h5>
            <p>{formatCurrency(summary.expense)}</p>
          </div>
          <div className="total balance text-success shadow-lg">
            <h5>Total Balance</h5>
            <p>{formatCurrency(summary.balance)}</p>
          </div>
          <div className="total balance shadow-lg">
            <h5>Hello,</h5>
            <p>{user?.username}</p>
          </div>
        </div>
      </div>

      {charts}
      {filters}

      <div className={`transaction-panel shadow-lg ${loading ? "is-loading" : ""}`} aria-busy={loading}>
        <div className="transaction-list">
          {items.length === 0 ? (
            <p className="empty-state">
              {loading ? "Loading transactions…" : total === 0 && summary.count > 0 ? "No transactions match these filters" : "No transactions to show"}
            </p>
          ) : (
            items.map((item) => (
              <TransactionItems key={item._id} item={item} onEdit={onEdit} onRequestDelete={setPendingDelete} />
            ))
          )}
        </div>

        {pages > 1 && (
          <div className="pagination-bar">
            <nav className="pagination" aria-label="Transaction pages">
              {Array.from({ length: pages }, (_, index) => index + 1).map((pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  onClick={() => setPage(pageNumber)}
                  aria-current={page === pageNumber ? "page" : undefined}
                  className={`btn btn-sm shadow ${page === pageNumber ? "active" : ""}`}
                >
                  {pageNumber}
                </button>
              ))}
            </nav>
          </div>
        )}
      </div>

      <Modal show={Boolean(pendingDelete)} onClose={closeModal} title="Delete transaction">
        <p>
          Are you sure you want to delete <strong>{pendingDelete?.description}</strong> (
          {formatCurrency(pendingDelete?.amount)})?
        </p>
        {deleteError && <div className="alert alert-danger py-2" role="alert">{deleteError}</div>}
        <div className="d-flex gap-2 justify-content-end">
          <button type="button" onClick={confirmDelete} className="btn btn-warning shadow" disabled={deleting}>
            {deleting ? "Deleting…" : "Confirm"}
          </button>
          <button type="button" onClick={closeModal} className="btn btn-danger shadow" disabled={deleting}>
            Cancel
          </button>
        </div>
      </Modal>
    </>
  );
}
