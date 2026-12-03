"use client";
import { useEffect, useRef, useState } from "react";
import "./Charts.css";
import { STATS_MONTHS, useTransactions } from "../Context/ExpenseContext";
import { formatCompactCurrency, formatCurrency, formatMonth } from "../lib/format";

// Dependency-free SVG charts (no chart library: ~200 lines instead of ~100 kB).
// Design rules followed: one y-axis, thin bars with rounded data-ends anchored to
// the baseline, a 2px gap between neighbouring bars, recessive grid, a legend for the
// two series, a hover/focus tooltip, a table view, and colours from CSS variables
// that have separate, validated light and dark values (see theme.css).

const HEIGHT = 220;
const MARGIN = { top: 12, right: 8, bottom: 28, left: 64 };
const BAR_GAP = 2;
const RADIUS = 4;

// Round axis steps (1, 2, 2.5, 5 x 10^n) so ticks read ₹0, ₹5K, ₹10K ...
function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude;
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = 0; value <= top + step / 2; value += step) ticks.push(value);
  return ticks;
}

// A column whose top (data end) is rounded and whose bottom sits flat on the baseline.
function columnPath(x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function useElementWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function Legend() {
  return (
    <ul className="chart-legend" aria-label="Legend">
      <li><span className="swatch swatch-income" aria-hidden="true" />Income</li>
      <li><span className="swatch swatch-expense" aria-hidden="true" />Expense</li>
    </ul>
  );
}

function MonthlyChart({ monthly }) {
  const [ref, width] = useElementWidth();
  const [active, setActive] = useState(null);

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const ticks = niceTicks(Math.max(...monthly.flatMap((m) => [m.income, m.expense])));
  const top = ticks.at(-1);
  const y = (value) => MARGIN.top + plotHeight - (value / top) * plotHeight;

  const groupWidth = plotWidth / monthly.length;
  const barWidth = Math.max(4, Math.min(28, (groupWidth * 0.6 - BAR_GAP) / 2));

  const bar = (value, x, className) => {
    if (value <= 0) return null;
    const height = Math.max(2, (value / top) * plotHeight); // tiny values stay visible
    return <path className={className} d={columnPath(x, MARGIN.top + plotHeight - height, barWidth, height, RADIUS)} />;
  };

  const activeMonth = active === null ? null : monthly[active];
  // The tooltip sits BESIDE the hovered column (never on top of its bars): to the
  // right for columns in the left half, to the left for the rest.
  const placeRight = active !== null && active < monthly.length / 2;
  const tooltipX = active === null ? 0 : MARGIN.left + groupWidth * (placeRight ? active + 1 : active);

  return (
    <div className="chart-canvas" ref={ref}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label="Income and expenses per month">
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} />
              <text className="chart-axis" x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                {formatCompactCurrency(tick)}
              </text>
            </g>
          ))}
          {monthly.map((month, index) => {
            const groupX = MARGIN.left + groupWidth * index;
            const center = groupX + groupWidth / 2;
            return (
              <g key={month.month}>
                {active === index && (
                  <rect className="chart-hover" x={groupX + 2} y={MARGIN.top} width={groupWidth - 4} height={plotHeight} rx={6} />
                )}
                {bar(month.income, center - barWidth - BAR_GAP / 2, "bar-income")}
                {bar(month.expense, center + BAR_GAP / 2, "bar-expense")}
                <text className="chart-axis" x={center} y={HEIGHT - 8} textAnchor="middle">
                  {formatMonth(month.month)}
                </text>
                {/* Hit target: the whole column, bigger than the bars, keyboard focusable */}
                <rect
                  className="chart-hit"
                  x={groupX}
                  y={MARGIN.top}
                  width={groupWidth}
                  height={plotHeight}
                  tabIndex={0}
                  aria-label={`${formatMonth(month.month, { withYear: true })}: income ${formatCurrency(month.income)}, expense ${formatCurrency(month.expense)}`}
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
          <line className="chart-baseline" x1={MARGIN.left} x2={width - MARGIN.right} y1={y(0)} y2={y(0)} />
        </svg>
      )}
      {activeMonth && (
        <div
          className={`chart-tooltip ${placeRight ? "is-right" : "is-left"}`}
          style={{ left: tooltipX, top: MARGIN.top }}
          role="status"
        >
          <strong>{formatMonth(activeMonth.month, { withYear: true })}</strong>
          <span><i className="swatch swatch-income" aria-hidden="true" />Income <b>{formatCurrency(activeMonth.income)}</b></span>
          <span><i className="swatch swatch-expense" aria-hidden="true" />Expense <b>{formatCurrency(activeMonth.expense)}</b></span>
          <span className="chart-tooltip-net">Net <b>{formatCurrency(activeMonth.income - activeMonth.expense)}</b></span>
        </div>
      )}
    </div>
  );
}

function CategoryBars({ rows }) {
  const max = Math.max(...rows.map((r) => r.total));
  const sum = rows.reduce((acc, r) => acc + r.total, 0);
  return (
    <ul className="category-bars">
      {rows.map((row) => {
        const share = Math.round((row.total / sum) * 100);
        return (
          <li key={row.category} title={`${row.category}: ${formatCurrency(row.total)} (${share}%)`}>
            <span className="category-name">{row.category}</span>
            <span className="category-track">
              <span className="category-fill" style={{ width: `${Math.max(1, (row.total / max) * 100)}%` }} />
            </span>
            <span className="category-value">
              {formatCurrency(row.total)} <small>{share}%</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function StatsTables({ monthly, expenseByCategory }) {
  return (
    <div className="chart-tables">
      <table className="table table-sm">
        <caption>Income and expenses per month</caption>
        <thead>
          <tr><th scope="col">Month</th><th scope="col" className="text-end">Income</th><th scope="col" className="text-end">Expense</th><th scope="col" className="text-end">Net</th></tr>
        </thead>
        <tbody>
          {monthly.map((m) => (
            <tr key={m.month}>
              <th scope="row">{formatMonth(m.month, { withYear: true })}</th>
              <td className="text-end">{formatCurrency(m.income)}</td>
              <td className="text-end">{formatCurrency(m.expense)}</td>
              <td className="text-end">{formatCurrency(m.income - m.expense)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {expenseByCategory.length > 0 && (
        <table className="table table-sm">
          <caption>Expenses by category</caption>
          <thead>
            <tr><th scope="col">Category</th><th scope="col" className="text-end">Total</th></tr>
          </thead>
          <tbody>
            {expenseByCategory.map((row) => (
              <tr key={row.category}>
                <th scope="row">{row.category}</th>
                <td className="text-end">{formatCurrency(row.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function Charts() {
  const { stats } = useTransactions();
  const [view, setView] = useState("chart");

  if (!stats) return null;
  const { monthly, expenseByCategory } = stats;
  const hasData = monthly.some((m) => m.income > 0 || m.expense > 0);

  return (
    <section className="chart-card shadow-lg" aria-labelledby="insights-title">
      <header className="chart-header">
        <h2 id="insights-title">Last {STATS_MONTHS} months</h2>
        {hasData && (
          <div className="btn-group btn-group-sm" role="group" aria-label="Chart or table view">
            <button type="button" className={`btn btn-outline-secondary ${view === "chart" ? "active" : ""}`} aria-pressed={view === "chart"} onClick={() => setView("chart")}>
              <i className="bi bi-bar-chart me-1" aria-hidden="true" />Chart
            </button>
            <button type="button" className={`btn btn-outline-secondary ${view === "table" ? "active" : ""}`} aria-pressed={view === "table"} onClick={() => setView("table")}>
              <i className="bi bi-table me-1" aria-hidden="true" />Table
            </button>
          </div>
        )}
      </header>

      {!hasData ? (
        <p className="chart-empty">Add a few transactions to see your monthly trends here.</p>
      ) : view === "table" ? (
        <StatsTables monthly={monthly} expenseByCategory={expenseByCategory} />
      ) : (
        <div className="chart-grid-layout">
          <figure className="chart-figure">
            <figcaption>Income vs expenses</figcaption>
            <Legend />
            <MonthlyChart monthly={monthly} />
          </figure>
          <figure className="chart-figure">
            <figcaption>Expenses by category</figcaption>
            {expenseByCategory.length ? (
              <CategoryBars rows={expenseByCategory} />
            ) : (
              <p className="chart-empty">No expenses in this period.</p>
            )}
          </figure>
        </div>
      )}
    </section>
  );
}
