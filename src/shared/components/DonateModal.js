"use client";

import Icon from "@/shared/components/Icon";
import { useEffect, useId, useState, useRef } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";
import { GITHUB_CONFIG } from "@/shared/constants/config";

export default function DonateModal({ isOpen, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const modalRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen || data) return;
    setLoading(true);
    setError("");
    fetch(GITHUB_CONFIG.donateUrl, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => setData(json))
      .catch((err) => setError(err.message || "Failed to load"))
      .finally(() => setLoading(false));
  }, [isOpen, data]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modalRef.current && !modalRef.current.contains(e.target)) onClose();
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close dialog"
        className="absolute inset-0 cursor-default bg-[var(--overlay)]"
        onClick={onClose}
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="donate-modal-panel relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text)] shadow-[var(--shadow-modal)] sm:max-h-[85vh] sm:rounded-[var(--radius-surface)]"
      >
        <div className="flex min-h-[60px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
          <h2 id={titleId} className="flex min-w-0 items-center gap-2 text-lg font-semibold leading-[26px] text-[var(--text)]">
            <Icon name="volunteer_activism" className="shrink-0 text-[var(--accent)]" />
            <span className="min-w-0 break-words">{data?.title || "Support KRouter9"}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
            aria-label="Close"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {loading && (
            <div role="status" aria-busy="true" className="flex items-center justify-center py-10 text-[var(--text-muted)]">
              <Icon name="progress_activity" className="me-2 text-[18px] motion-safe:animate-spin motion-reduce:hidden" />
              <span>Loading...</span>
            </div>
          )}
          {error && (
            <div role="alert" className="py-4 text-sm text-[var(--danger)]">
              Failed to load donate info: {error}
            </div>
          )}
          {!loading && !error && data && (
            <>
              {data.message && (
                <p className="mb-6 text-center text-sm text-[var(--text-muted)]">{data.message}</p>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {data.channels?.map((ch) => (
                  <DonateChannelCard key={ch.id} channel={ch} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function DonateChannelCard({ channel }) {
  const { label, description, icon, url, qr } = channel;
  return (
    <div className="flex min-w-0 flex-col items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--text)]">
      <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-[var(--accent-pill-bg)] text-[var(--accent)]">
        <Icon name={icon} className="text-[26px]" />
      </div>
      <div className="mb-1 font-semibold text-[var(--text)]">{label}</div>
      {description && (
        <div className="mb-3 text-center text-xs text-[var(--text-muted)]">{description}</div>
      )}
      {qr && (
        <img
          src={qr}
          alt={`${label} QR`}
          className="aspect-square w-full max-w-[180px] rounded-[var(--radius-compact)] bg-white p-1 object-contain"
          loading="lazy"
          decoding="async"
        />
      )}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-transparent bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--on-accent)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
        >
          Open
          <Icon name="open_in_new" className="text-[16px]" />
        </a>
      )}
    </div>
  );
}

DonateModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};
