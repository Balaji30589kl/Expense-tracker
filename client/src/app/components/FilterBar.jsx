"use client";
import { useEffect, useState } from "react";
import { EMPTY_FILTERS, useTransactions } from "../Context/ExpenseContext";
import { getErrorMessage } from "../lib/api";
import { toDateInputValue } from "../lib/format";

const SEARCH_DELAY_MS = 300;

// One row of filters above the list: search, category, date range, export.
// All filtering happens on the server; this component only edits `filters`.
export default function FilterBar() {
  const { filters, setFilters, resetFilters, meta, total, exportCsv } = useTransactions();
  const [searchText, setSearchText] = useState(filters.q);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  // Debounced search: wait until the user stops typing before asking the server,
  // instead of sending one request per keystroke.
  useEffect(() => {
    if (searchText.trim() === filters.q.trim()) return undefined; // nothing new to search
    const timer = setTimeout(() => setFilters({ q: searchText.trim() }), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText, filters.q, setFilters]);

  // With a type selected, offer only that type's categories; otherwise all of them.
  const categoryOptions =
    filters.type === "All"
      ? [...new Set(meta.types.flatMap((type) => meta.categories[type] || []))]
      : meta.categories[filters.type] || [];

  const isFiltered =
    filters.q !== EMPTY_FILTERS.q ||
    filters.category !== EMPTY_FILTERS.category ||
    filters.from !== EMPTY_FILTERS.from ||
    filters.to !== EMPTY_FILTERS.to ||
    filters.type !== EMPTY_FILTERS.type;

  const clearAll = () => {
    setSearchText("");
    resetFilters();
  };

  const handleExport = async () => {
    setExportError("");
    setExporting(true);
    try {
      await exportCsv();
    } catch (err) {
      setExportError(getErrorMessage(err, "Could not export transactions."));
    } finally {
      setExporting(false);
    }
  };

  const today = toDateInputValue();

  return (
    <section className="filter-bar shadow-lg" aria-label="Search and filter transactions">
      <div className="filter-field filter-search">
        <label htmlFor="filter-q" className="visually-hidden">Search descriptions</label>
        <i className="bi bi-search" aria-hidden="true" />
        <input
          id="filter-q"
          type="search"
          className="form-control"
          placeholder="Search descriptions…"
          maxLength={100}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />
      </div>

      <div className="filter-field">
        <label htmlFor="filter-category" className="form-label">Category</label>
        <select
          id="filter-category"
          className="form-select"
          value={filters.category}
          onChange={(e) => setFilters({ category: e.target.value })}
        >
          <option value="All">All categories</option>
          {categoryOptions.map((category) => (
            <option key={category} value={category}>{category}</option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="filter-from" className="form-label">From</label>
        <input
          id="filter-from"
          type="date"
          className="form-control"
          max={filters.to || today}
          value={filters.from}
          onChange={(e) => setFilters({ from: e.target.value })}
        />
      </div>

      <div className="filter-field">
        <label htmlFor="filter-to" className="form-label">To</label>
        <input
          id="filter-to"
          type="date"
          className="form-control"
          min={filters.from || undefined}
          max={today}
          value={filters.to}
          onChange={(e) => setFilters({ to: e.target.value })}
        />
      </div>

      <div className="filter-actions">
        <span className="filter-count" aria-live="polite">
          {total} {total === 1 ? "result" : "results"}
        </span>
        {isFiltered && (
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={clearAll}>
            Clear filters
          </button>
        )}
        <button type="button" className="btn btn-sm btn-outline-primary" onClick={handleExport} disabled={exporting || total === 0}>
          <i className="bi bi-download me-1" aria-hidden="true" />
          {exporting ? "Exporting…" : "Export CSV"}
        </button>
      </div>
      {exportError && <div className="alert alert-danger py-1 px-2 mb-0 w-100" role="alert">{exportError}</div>}
    </section>
  );
}
