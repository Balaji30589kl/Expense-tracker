"use client";
import { useState } from "react";
import { useAuth } from "../../Context/AuthContext";
import { getErrorMessage } from "../../lib/api";

const EMPTY_FORM = { username: "", email: "", password: "" };

export default function SignUp({ onSignedUp, onSwitchToSignIn }) {
  const { signUp } = useAuth();
  // Controlled inputs: React state is the single source of truth, so resetting the
  // form is just setForm(EMPTY_FORM) - no refs or direct DOM manipulation needed.
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const message = await signUp(form);
      setForm(EMPTY_FORM);
      onSignedUp(message);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="formcomponent">
      <div className="Authcontainer">
        <h2>Create Account</h2>
        <p className="auth-subtitle">Join Expense Tracker today</p>

        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="input-container">
            <label htmlFor="username">Username</label>
            <input
              type="text"
              id="username"
              name="username"
              placeholder="Choose a username"
              autoComplete="username"
              maxLength={50}
              value={form.username}
              onChange={updateField("username")}
              required
            />
          </div>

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
              placeholder="At least 6 characters"
              autoComplete="new-password"
              minLength={6}
              maxLength={72}
              value={form.password}
              onChange={updateField("password")}
              required
            />
          </div>

          <button type="submit" disabled={submitting}>
            {submitting ? "Creating account…" : "Sign Up"}
          </button>
        </form>

        <div className="auth-toggle-section">
          <span className="auth-toggle-text">Already have an account?</span>
          <span
            className="auth-toggle-link"
            role="button"
            tabIndex={0}
            onClick={onSwitchToSignIn}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSwitchToSignIn()}
          >
            Sign In
          </span>
        </div>
      </div>
    </div>
  );
}
