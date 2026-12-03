"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./Modal.css";

// Accessible, reusable modal dialog.
// - Rendered only while open (no hidden copies in the DOM).
// - Portalled to <body>, so a transformed/animated ancestor can't break `position: fixed`.
// - Closes on Escape or a click on the backdrop; focuses the dialog when opened.
export default function Modal({ show, onClose, title, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!show) return undefined;
    dialogRef.current?.focus();
    const onKeyDown = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [show, onClose]);

  if (!show || typeof document === "undefined") return null;

  return createPortal(
    <div className="app-modal display-block" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section
        className="modal-main"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={dialogRef}
      >
        {children}
      </section>
    </div>,
    document.body
  );
}
