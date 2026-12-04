import axios from "axios";

// Single, pre-configured HTTP client used by the whole app.
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export const api = axios.create({
  baseURL: `${API_BASE}/api`,
  withCredentials: true, // send/receive the httpOnly session cookies cross-origin
  timeout: 15000,
});

// Lets AuthContext react when the session is really over (refresh failed too)
// without every caller handling 401 separately.
let unauthorizedHandler = null;
export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

// Requests where a 401 means "wrong credentials / bad link", not "access token expired",
// so they must never trigger a refresh-and-retry.
const NO_REFRESH = ["/auth/signin", "/auth/signup", "/auth/refresh", "/auth/signout", "/auth/forgot-password", "/auth/reset-password"];

// Single-flight refresh: if five requests fail at once, only ONE /auth/refresh call is
// made and all five wait for it, then retry. (Five parallel refreshes would trip the
// server's refresh-token reuse detection.)
let refreshInFlight = null;
function refreshSession() {
  refreshInFlight ??= api.post("/auth/refresh").finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isUnauthorized = error.response?.status === 401;
    const canRefresh = original && !original._retry && !NO_REFRESH.some((path) => original.url?.startsWith(path));

    if (isUnauthorized && canRefresh) {
      original._retry = true; // retry at most once, so a broken session can't loop
      let refreshed = false;
      try {
        await refreshSession(); // the server sets fresh cookies
        refreshed = true;
      } catch {
        // refresh token missing/expired/revoked: the session is really over
      }
      if (refreshed) return api(original);
    }
    // Reached when the refresh failed (or for auth forms, where it is harmless:
    // AuthContext ignores it unless the user was signed in).
    if (isUnauthorized && unauthorizedHandler) unauthorizedHandler();
    return Promise.reject(error);
  }
);

// Turns any Axios error into a message that is safe and useful to show a user.
// The server always answers errors as { error: "..." }.
export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (error?.response?.data?.error) return error.response.data.error;
  if (error?.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
  if (error?.request && !error.response) return "Cannot reach the server. Check that it is running.";
  return fallback;
}

// Downloads a file from an authenticated endpoint. A plain <a href> would not go through
// the interceptor (no refresh-on-401), so the file is fetched as a Blob and saved.
export async function downloadFile(url, params, fallbackName) {
  const response = await api.get(url, { params, responseType: "blob" });
  const disposition = response.headers["content-disposition"] || "";
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || fallbackName;
  const href = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  return filename;
}
