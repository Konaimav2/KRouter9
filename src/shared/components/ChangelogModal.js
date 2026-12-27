"use client";

import Icon from "@/shared/components/Icon";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { GITHUB_CONFIG } from "@/shared/constants/config";

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

export default function ChangelogModal({ isOpen, onClose }) {
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const modalRef = useRef(null);
  const closeButtonRef = useRef(null);
  // Header passes an inline onClose; keep the latest in a ref so the focus
  // effect runs once per open instead of on every parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || html) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError("");
    Promise.all([
      fetch(GITHUB_CONFIG.changelogUrl).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      }),
      import("marked"),
    ])
      .then(([md, { marked }]) => {
        marked.setOptions({ gfm: true, breaks: true });
        setHtml(marked.parse(md));
      })
      .catch((err) => setError(err.message || "Failed to load"))
      .finally(() => setLoading(false));
  }, [isOpen, html]);

  // Focus moves into the dialog on open, Escape closes it, Tab stays inside,
  // and focus returns to the opener (the Change Log button) on close.
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;
    const opener = document.activeElement;
    closeButtonRef.current?.focus?.();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault?.();
        event.stopPropagation?.();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab" || !modalRef.current) return;
      const nodes = [...modalRef.current.querySelectorAll(FOCUSABLE)];
      if (!nodes.length) { event.preventDefault(); return; }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !modalRef.current.contains(active))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || !modalRef.current.contains(active))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener && opener.isConnected !== false) opener.focus?.();
    };
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modalRef.current && !modalRef.current.contains(e.target)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center sm:items-center sm:p-4">
      {/* Overlay */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close dialog"
        className="absolute inset-0 cursor-default bg-[var(--overlay)]"
        onClick={onClose}
      />

      {/* Modal content */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Change Log"
        className="changelog-modal relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text)] shadow-[var(--shadow-modal)] sm:max-h-[85vh] sm:rounded-[var(--radius-surface)]"
      >
        {/* Header */}
        <div className="flex min-h-[60px] shrink-0 items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-[26px] text-[var(--text)]">Change Log</h2>
            <p className="mt-0.5 text-micro text-[var(--text-muted)]">Release history, newest first</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="-my-1 -me-2 grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
            aria-label="Close"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        {/* Body */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Change Log entries"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring-color)] sm:px-6"
        >
          {loading && (
            <div role="status" aria-busy="true" className="flex items-center justify-center py-10 text-[var(--text-muted)]">
              <Icon name="progress_activity" className="me-2 text-[18px] motion-safe:animate-spin motion-reduce:hidden" />
              <span>Loading...</span>
            </div>
          )}
          {error && (
            <div role="alert" className="py-4 text-sm text-[var(--danger)]">
              Failed to load changelog: {error}
            </div>
          )}
          {!loading && !error && html && (
            <div
              className="changelog-body text-[var(--text)]"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

ChangelogModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};
