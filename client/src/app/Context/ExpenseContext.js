"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import { api, downloadFile, getErrorMessage } from "../lib/api";
import { endOfLocalDay, startOfLocalDay } from "../lib/format";
import { useAuth } from "./AuthContext";

export const PAGE_SIZE = 5;
export const FILTERS = ["All", "Income", "Expense"];
export const STATS_MONTHS = 6;

const EMPTY_SUMMARY = { income: 0, expense: 0, balance: 0, count: 0 };
export const EMPTY_FILTERS = { type: "All", category: "All", q: "", from: "", to: "" };
const EMPTY_META = { types: ["Income", "Expense"], categories: { Income: ["Other"], Expense: ["Other"] } };

const initialState = {
  // What the user is looking at
  filters: EMPTY_FILTERS,
  page: 1,
  // Incremented after every create/update/delete to trigger a re-fetch
  reloadKey: 0,
  // One page of data from the server
  items: [],
  total: 0,
  pages: 1,
  summary: EMPTY_SUMMARY,
  stats: null,
  meta: EMPTY_META,
  loading: false,
  error: "",
};

function transactionReducer(state, action) {
  switch (action.type) {
    case "SET_FILTERS": {
      const filters = { ...state.filters, ...action.payload };
      // A category belongs to one type, so switching type clears the category filter.
      if (action.payload.type !== undefined && action.payload.type !== state.filters.type) filters.category = "All";
      // Any filter change starts again from page 1.
      return { ...state, filters, page: 1 };
    }
    case "SET_PAGE":
      return { ...state, page: action.payload };
    case "RELOAD":
      return { ...state, reloadKey: state.reloadKey + 1, page: action.payload?.page ?? state.page };
    case "LIST_START":
      return { ...state, loading: true };
    case "LIST_SUCCESS": {
      const { items, total, pages, page } = action.payload;
      // The server may clamp `page` (e.g. the last item on the last page was deleted).
      return { ...state, loading: false, items, total, pages, page };
    }
    case "SUMMARY_SUCCESS":
      return { ...state, summary: action.payload };
    case "STATS_SUCCESS":
      return { ...state, stats: action.payload };
    case "META_SUCCESS":
      return { ...state, meta: action.payload };
    case "REQUEST_FAILED":
      return { ...state, loading: false, error: action.payload };
    case "CLEAR_ERROR":
      return { ...state, error: "" };
    case "RESET":
      return initialState;
    default:
      return state;
  }
}

// UI filters -> API query params. Dates picked in the browser are LOCAL days, so they
// are converted to exact instants (start of "from" day, end of "to" day) here.
function toQueryParams({ type, category, q, from, to }) {
  const params = {};
  if (type !== "All") params.type = type;
  if (category !== "All") params.category = category;
  if (q.trim()) params.q = q.trim();
  if (from) params.from = startOfLocalDay(from).toISOString();
  if (to) params.to = endOfLocalDay(to).toISOString();
  return params;
}

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

export const ExpenseContext = createContext(null);

export function TransactionProvider({ children }) {
  const { status: authStatus } = useAuth();
  const [state, dispatch] = useReducer(transactionReducer, initialState);
  const { filters, page, reloadKey } = state;
  const isSignedIn = authStatus === "authenticated";

  // Clear everything when the user signs out so the next user never sees stale data.
  useEffect(() => {
    if (!isSignedIn) dispatch({ type: "RESET" });
  }, [isSignedIn]);

  // Types and categories come from the server, the same lists it validates against.
  useEffect(() => {
    if (!isSignedIn) return undefined;
    let ignore = false;
    api
      .get("/meta")
      .then(({ data }) => !ignore && dispatch({ type: "META_SUCCESS", payload: data }))
      .catch(() => {}); // the form still works with the "Other" fallback
    return () => {
      ignore = true;
    };
  }, [isSignedIn]);

  // Fetch the current page whenever the filters, page or reloadKey change.
  // `ignore` drops responses from requests that were superseded (e.g. the user
  // typed quickly in the search box) so an older response can never overwrite a
  // newer one.
  useEffect(() => {
    if (!isSignedIn) return undefined;
    let ignore = false;
    dispatch({ type: "LIST_START" });
    api
      .get("/transactions", { params: { page, limit: PAGE_SIZE, ...toQueryParams(filters) } })
      .then(({ data }) => !ignore && dispatch({ type: "LIST_SUCCESS", payload: data }))
      .catch((error) => !ignore && dispatch({ type: "REQUEST_FAILED", payload: getErrorMessage(error, "Could not load transactions.") }));
    return () => {
      ignore = true;
    };
  }, [isSignedIn, filters, page, reloadKey]);

  // Totals and charts cover ALL transactions, regardless of the active filters or page.
  useEffect(() => {
    if (!isSignedIn) return undefined;
    let ignore = false;
    api
      .get("/transactions/summary")
      .then(({ data }) => !ignore && dispatch({ type: "SUMMARY_SUCCESS", payload: data }))
      .catch((error) => !ignore && dispatch({ type: "REQUEST_FAILED", payload: getErrorMessage(error, "Could not load totals.") }));
    api
      .get("/transactions/stats", { params: { months: STATS_MONTHS, tz: browserTimeZone() } })
      .then(({ data }) => !ignore && dispatch({ type: "STATS_SUCCESS", payload: data }))
      .catch((error) => !ignore && dispatch({ type: "REQUEST_FAILED", payload: getErrorMessage(error, "Could not load charts.") }));
    return () => {
      ignore = true;
    };
  }, [isSignedIn, reloadKey]);

  const setFilters = useCallback((changes) => dispatch({ type: "SET_FILTERS", payload: changes }), []);
  const resetFilters = useCallback(() => dispatch({ type: "SET_FILTERS", payload: EMPTY_FILTERS }), []);
  const setPage = useCallback((value) => dispatch({ type: "SET_PAGE", payload: value }), []);
  const clearError = useCallback(() => dispatch({ type: "CLEAR_ERROR" }), []);

  // Mutations are "pessimistic": wait for the server, then re-fetch the current view.
  // Re-fetching (instead of patching the local array) keeps pagination, sorting,
  // filtering, totals and charts correct by construction. Errors are re-thrown so
  // the component that started the action can show them.
  const createTransaction = useCallback(async (input) => {
    await api.post("/transactions", input);
    dispatch({ type: "RELOAD", payload: { page: 1 } });
  }, []);

  const updateTransaction = useCallback(async (id, changes) => {
    try {
      await api.patch(`/transactions/${id}`, changes);
    } finally {
      dispatch({ type: "RELOAD" }); // also resyncs if the item was deleted elsewhere (404)
    }
  }, []);

  const deleteTransaction = useCallback(async (id) => {
    try {
      await api.delete(`/transactions/${id}`);
    } finally {
      dispatch({ type: "RELOAD" });
    }
  }, []);

  // Exports exactly what the current filters select (all pages).
  const exportCsv = useCallback(
    () => downloadFile("/transactions/export", toQueryParams(filters), "transactions.csv"),
    [filters]
  );

  const value = useMemo(
    () => ({
      ...state,
      // Kept for the navigation (type filter)
      filter: state.filters.type,
      setFilter: (type) => setFilters({ type }),
      setFilters,
      resetFilters,
      setPage,
      clearError,
      createTransaction,
      updateTransaction,
      deleteTransaction,
      exportCsv,
    }),
    [state, setFilters, resetFilters, setPage, clearError, createTransaction, updateTransaction, deleteTransaction, exportCsv]
  );

  return <ExpenseContext.Provider value={value}>{children}</ExpenseContext.Provider>;
}

export function useTransactions() {
  const context = useContext(ExpenseContext);
  if (!context) throw new Error("useTransactions must be used inside <TransactionProvider>");
  return context;
}
