"use client";
import { useAuth } from "../Context/AuthContext";
import { useTransactions } from "../Context/ExpenseContext";
import ThemeToggle from "./ThemeToggle";

const NAV_ITEMS = [
  { filter: "All", label: "Show All Transactions", icon: "bi-bank" },
  { filter: "Income", label: "Show Only Income", icon: "bi-cash-coin" },
  { filter: "Expense", label: "Show Only Expenses", icon: "bi-wallet2" },
];

export default function Navigation() {
  const { user, signOut } = useAuth();
  const { filter, setFilter } = useTransactions();

  return (
    <nav className="navigationContainer shadow-lg" aria-label="Transaction filters">
      <h2>EXPENSE TRACKER</h2>
      <div className="nav-list px-4">
        {NAV_ITEMS.map((item) => (
          <div className="d-flex gap-2 text-dark" key={item.filter}>
            <i className={`bi ${item.icon}`} aria-hidden="true" />
            <button
              type="button"
              className={`nav-item-btn ${filter === item.filter ? "active" : ""}`}
              aria-pressed={filter === item.filter}
              onClick={() => setFilter(item.filter)}
            >
              {item.label}
            </button>
          </div>
        ))}
      </div>
      <div className="nav-user">
        <span>
          <i className="bi bi-person-circle me-1" aria-hidden="true" />
          {user?.username}
        </span>
        <div className="d-flex align-items-center gap-2">
          <ThemeToggle />
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={signOut}>
            Sign Out
          </button>
        </div>
      </div>
    </nav>
  );
}
