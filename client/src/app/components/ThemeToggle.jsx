"use client";
import { useSyncExternalStore } from "react";

export const THEME_STORAGE_KEY = "et-theme";

// The <html data-theme> attribute (set before paint by the script in layout.js) is
// the single source of truth. useSyncExternalStore subscribes to it, so every toggle
// on the page stays in sync and server/client renders never mismatch.
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const getSnapshot = () => document.documentElement.dataset.theme || "light";
const getServerSnapshot = () => "light";

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.setAttribute("data-bs-theme", theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage blocked (private mode): the choice lasts for this page only
  }
}

export default function ThemeToggle({ floating = false }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={`theme-toggle ${floating ? "theme-toggle-floating" : ""}`}
      onClick={() => applyTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      <i className={`bi ${theme === "dark" ? "bi-sun" : "bi-moon-stars"}`} aria-hidden="true" />
    </button>
  );
}
