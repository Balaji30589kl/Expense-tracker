"use client";
import "./Style.css";
import Auth from "./Auth/Auth";
import Expense from "./Expense";
import { useAuth } from "../Context/AuthContext";

// Auth gate: decides which screen to show based on the session status.
export default function Main() {
  const { status } = useAuth();

  if (status === "loading") {
    return (
      <div className="app-loading">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading…</span>
        </div>
      </div>
    );
  }

  return status === "authenticated" ? <Expense /> : <Auth />;
}
