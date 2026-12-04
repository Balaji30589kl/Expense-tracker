// Display helpers. Intl handles decimals, grouping (1,00,000) and the ₹ symbol
// correctly, instead of appending ".00" to whatever number we have.
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const compactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatCurrency = (value) => currencyFormatter.format(Number(value) || 0);
// For chart axes: ₹1.2K, ₹3.4L ...
export const formatCompactCurrency = (value) => compactFormatter.format(Number(value) || 0);

// Dates from the server are ISO strings, so parsing is reliable in every browser.
export function formatDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// "2026-07" -> "Jul 2026" / "Jul"
export function formatMonth(key, { withYear = false } = {}) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, 15));
  return date.toLocaleDateString("en-IN", { month: "short", ...(withYear && { year: "numeric" }), timeZone: "UTC" });
}

const pad = (n) => String(n).padStart(2, "0");

// Value for <input type="date"> in the user's LOCAL time zone ("YYYY-MM-DD").
// (toISOString() would use UTC and show yesterday's date late at night in India.)
export function toDateInputValue(dateLike = new Date()) {
  const date = new Date(dateLike);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// "YYYY-MM-DD" (local) -> Date at local noon / start / end of that day.
function localDate(value, hours, minutes, seconds, ms) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d, hours, minutes, seconds, ms);
}
export const localNoon = (value) => localDate(value, 12, 0, 0, 0);
export const startOfLocalDay = (value) => localDate(value, 0, 0, 0, 0);
export const endOfLocalDay = (value) => localDate(value, 23, 59, 59, 999);
