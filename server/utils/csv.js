// Minimal, safe CSV builder.
// 1. Quotes every cell and doubles embedded quotes (RFC 4180), so commas, quotes and
//    newlines in descriptions can't break the columns.
// 2. Neutralises "CSV/formula injection": spreadsheet apps execute cells that start
//    with = + - @ (or tab/CR) as formulas, e.g. =HYPERLINK("http://evil",...).
//    Such text cells are prefixed with an apostrophe so they are shown as text.
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && FORMULA_START.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(headers, rows) {
  const lines = [headers.map(cell).join(",")];
  for (const row of rows) lines.push(row.map(cell).join(","));
  // Leading BOM makes Excel open the file as UTF-8 (₹ and non-English text render correctly).
  return "﻿" + lines.join("\r\n") + "\r\n";
}

module.exports = { toCsv };
