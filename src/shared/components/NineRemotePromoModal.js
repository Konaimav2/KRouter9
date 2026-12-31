"use client";

import Icon from "@/shared/components/Icon";
import Button from "@/shared/components/Button";
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useOverlayLayer } from "@/shared/components/Modal";

const FEATURES = [
  { icon: "terminal", label: "Terminal", desc: "Full shell access" },
  { icon: "cast", label: "Desktop", desc: "Screen sharing" },
  { icon: "folder_open", label: "Files", desc: "Browse & edit files" },
];

const BULLETS = [
  { icon: "qr_code_scanner", text: "Scan QR to connect instantly" },
  { icon: "wifi_off", text: "No port forwarding needed" },
  { icon: "devices", text: "Works on any device" },
];

const NINE_REMOTE_URL = "https://9remote.cc";

export default function NineRemotePromoModal({ isOpen, onClose }) {
  const panelRef = useRef(null);
  const headingId = useId();
  useOverlayLayer({ isOpen, onClose, panelRef });

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close dialog"
        className="wr-overlay-scrim absolute inset-0 bg-[var(--overlay)]"
        onClick={onClose}
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="wr-promo-panel wr-modal-panel relative flex w-full max-w-[480px] flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text)] shadow-[var(--shadow-modal)] focus:outline-none"
      >
        {/* Header */}
        <div className="flex min-h-[60px] items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex size-7 items-center justify-center rounded-[var(--radius-compact)] bg-[var(--accent)]">
              <Icon name="terminal" size={16} className="text-[var(--on-accent)]" />
            </div>
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--accent)]">9Remote</span>
          </div>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close"
            className="inline-flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-6 px-7 pb-9 pt-7">
          {/* Hero */}
          <div className="mt-2 flex flex-col items-center gap-2 text-center">
            <div className="mb-1 flex size-14 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)]">
              <Icon name="terminal" size={30} className="text-[var(--on-accent)]" />
            </div>
            <h2 id={headingId} className="text-lg font-bold tracking-tight text-[var(--text)]">9Remote</h2>
            <p className="max-w-[220px] text-xs leading-5 text-[var(--text-muted)]">
              Access your terminal, desktop &amp; files from anywhere
            </p>
          </div>

          {/* Feature cards */}
          <div className="flex w-full gap-2">
            {FEATURES.map(({ icon, label, desc }) => (
              <div key={label} className="flex flex-1 flex-col items-center gap-1.5 rounded-[var(--radius-compact)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-1 py-4">
                <Icon name={icon} size={22} className="text-[var(--accent)]" />
                <p className="text-xs font-semibold text-[var(--text)]">{label}</p>
                <p className="text-center text-micro leading-4 text-[var(--text-muted)]">{desc}</p>
              </div>
            ))}
          </div>

          {/* Bullets */}
          <div className="flex w-full flex-col gap-3">
            {BULLETS.map(({ icon, text }) => (
              <div key={icon} className="flex items-center gap-2.5">
                <Icon name={icon} size={16} className="shrink-0 text-[var(--accent)]" />
                <span className="text-xs text-[var(--text-muted)]">{text}</span>
              </div>
            ))}
          </div>

          {/* CTA */}
          <Button
            type="button"
            fullWidth
            icon="open_in_new"
            onClick={() => window.open(NINE_REMOTE_URL, "_blank")}
          >
            Get 9Remote
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
