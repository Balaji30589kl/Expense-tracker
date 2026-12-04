"use client";
import { useState } from "react";
import Link from "next/link";
import "./Auth.css";
import { api, getErrorMessage } from "../../lib/api";
import ThemeToggle from "../ThemeToggle";

// Step 2 of a password reset: the page the emailed link opens (/reset-password?token=...).
export default function ResetPassword({ token }) {
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [error, setError] = useState(token ? "" : "This reset link is invalid or has expired");
  const [done, setDone] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password.length < 6) return setError("Password must be at least 6 characters.");
    if (form.password !== form.confirm) return setError("The two passwords do not match.");
    setSubmitting(true);
    try {
      const { data } = await api.post("/auth/reset-password", { token, password: form.password });
      setDone(data.message);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <ThemeToggle floating />
      <div className="formcomponent">
        <div className="Authcontainer">
          <h2>Choose a New Password</h2>
          <p className="auth-subtitle">For your Expense Tracker account</p>

          {done && <div className="alert alert-success py-2" role="status">{done}</div>}
          {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

          {!done && token && (
            <form onSubmit={handleSubmit}>
              <div className="input-container">
                <label htmlFor="new-password">New Password</label>
                <input
                  type="password"
                  id="new-password"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={72}
                  value={form.password}
                  onChange={updateField("password")}
                  required
                />
              </div>
              <div className="input-container">
                <label htmlFor="confirm-password">Confirm Password</label>
                <input
                  type="password"
                  id="confirm-password"
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={updateField("confirm")}
                  required
                />
              </div>
              <button type="submit" disabled={submitting}>
                {submitting ? "Saving…" : "Reset Password"}
              </button>
            </form>
          )}

          <div className="auth-toggle-section">
            <Link href="/" className="auth-toggle-link">
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
