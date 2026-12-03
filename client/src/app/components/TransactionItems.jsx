"use client";
import { formatCurrency, formatDate, formatDateTime } from "../lib/format";

// Presentational row: renders one transaction and reports user intent upwards.
export default function TransactionItems({ item, onEdit, onRequestDelete }) {
  const typeClass = item.type === "Income" ? "income" : "expense";

  return (
    <div className="transaction" data-testid="transaction-row">
      <div className="transaction-details">
        <span className="transaction-name">{item.description}</span>
        <div className="transaction-id">
          <span className="transaction-amount">{formatCurrency(item.amount)}</span>
          <span className={`transaction-type transaction-type-${typeClass}`}>{item.type}</span>
          <span className="transaction-category">
            <i className="bi bi-tag me-1" aria-hidden="true" />
            {item.category}
          </span>
        </div>
      </div>
      <div className="transaction-timestamp">
        <time className="transaction-date" dateTime={item.occurredAt} title={`Added ${formatDateTime(item.createdAt)}`}>
          {formatDate(item.occurredAt)}
        </time>
      </div>

      <div className="transaction-buttons">
        <button type="button" className="btn btn-warning" onClick={() => onEdit(item)}>
          Update
        </button>
        <button type="button" className="delete-btn btn btn-danger" onClick={() => onRequestDelete(item)}>
          Delete
        </button>
      </div>
    </div>
  );
}
