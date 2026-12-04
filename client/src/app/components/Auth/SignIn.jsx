"use client";
import { useState } from "react";
import { useAuth } from "../../Context/AuthContext";
import { getErrorMessage } from "../../lib/api";

export default function SignIn({ successMessage, onSwitchToSignUp, onForgotPassword }) {
  const { signIn, notice } = useAuth();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await signIn(form); // on success, AuthContext flips to "authenticated" and Main shows the dashboard
    } catch (err) {
      setError(getErrorMessage(err));
      setSubmitting(false);
    }
  };

  const info = successMessage || notice;

  return (
    <div className="formcomponent">
      <div className="Authcontainer">
        <h2>Sign In</h2>
        <p className="auth-subtitle">Welcome back to Expense Tracker</p>

        {info && <div className="alert alert-success py-2" role="status">{info}</div>}
        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="input-container">
            <label htmlFor="email">Email Address</label>
            <input
              type="email"
              id="email"
              name="email"
              placeholder="Enter your email"
              autoComplete="email"
              value={form.email}
              onChange={updateField("email")}
              required
            />
          </div>

          <div className="input-container">
            <label htmlFor="password">Password</label>
            <input
              type="password"
              id="password"
              name="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={form.password}
              onChange={updateField("password")}
              required
            />
          </div>

          <button type="button" className="auth-inline-link" onClick={onForgotPassword}>
            Forgot password?
          </button>

          <button type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <div className="auth-toggle-section">
          <span className="auth-toggle-text">Don&apos;t have an account?</span>
          <span
            className="auth-toggle-link"
            role="button"
            tabIndex={0}
            onClick={onSwitchToSignUp}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSwitchToSignUp()}
          >
            Sign Up
          </span>
        </div>
      </div>
    </div>
  );
}
