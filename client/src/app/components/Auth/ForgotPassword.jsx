"use client";
import { useState } from "react";
import { api, getErrorMessage } from "../../lib/api";

// Step 1 of a password reset: ask for the email. The server always answers with the
// same message (it never reveals whether an account exists) and emails a one-time
// link to /reset-password if it does.
export default function ForgotPassword({ onBackToSignIn }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const { data } = await api.post("/auth/forgot-password", { email });
      setMessage(data.message);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="formcomponent">
      <div className="Authcontainer">
        <h2>Forgot Password</h2>
        <p className="auth-subtitle">We&apos;ll email you a link to choose a new one</p>

        {message && <div className="alert alert-success py-2" role="status">{message}</div>}
        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        {!message && (
          <form onSubmit={handleSubmit}>
            <div className="input-container">
              <label htmlFor="forgot-email">Email Address</label>
              <input
                type="email"
                id="forgot-email"
                name="email"
                placeholder="Enter your email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" disabled={submitting}>
              {submitting ? "Sending…" : "Send Reset Link"}
            </button>
          </form>
        )}

        <div className="auth-toggle-section">
          <span className="auth-toggle-text">Remembered it?</span>
          <button type="button" className="auth-toggle-link auth-link-button" onClick={onBackToSignIn}>
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}
