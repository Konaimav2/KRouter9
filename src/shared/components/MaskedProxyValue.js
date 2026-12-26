"use client";

import Icon from "@/shared/components/Icon";
import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { ConfirmModal } from "@/shared/components/Modal";

// Masked proxy display: server-masked text, blurred, with confirm-to-reveal.
// Reveal hits a single-record `?confirm=true` endpoint (dashboard-auth,
// audit-logged, rate-limited, no-store server-side), copies via clipboard,
// and auto-hides after `autoHideMs`. Without `revealUrl` it renders masked-only.
export const PROXY_REVEAL_AUTO_HIDE_MS = 15000;

export default function MaskedProxyValue({
  masked,
  revealUrl = null,
  hasAuth = false,
  autoHideMs = PROXY_REVEAL_AUTO_HIDE_MS,
  className = "",
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revealed, setRevealed] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const hideTimer = useRef(null);
  const copyTimer = useRef(null);

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  if (!masked && !revealed) return null;

  const scheduleAutoHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      setRevealed(null);
      setCopied(false);
    }, autoHideMs);
  };

  const handleConfirmReveal = async () => {
    setConfirmOpen(false);
    if (!revealUrl) return;
    setLoading(true);
    setError("");
    try {
      const sep = revealUrl.includes("?") ? "&" : "?";
      const res = await fetch(`${revealUrl}${sep}confirm=true`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Reveal failed");
        return;
      }
      if (!data.proxyUrl) {
        setError("No proxy URL stored");
        return;
      }
      setRevealed(data.proxyUrl);
      scheduleAutoHide();
    } catch {
      setError("Reveal failed");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!revealed) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(revealed);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = revealed;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed");
    }
  };

  const handleHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setRevealed(null);
    setCopied(false);
    setError("");
  };

  if (revealed) {
    return (
      <span className={`wr-proxy-value inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 ${className}`}>
        <code
          data-testid="proxy-revealed"
          className="wr-proxy-value__code min-w-0 max-w-full truncate rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-micro text-[var(--text)]"
        >
          {revealed}
        </code>
        <button
          type="button"
          onClick={handleCopy}
          className="wr-proxy-value__btn inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--accent)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
          title="Copy to clipboard"
        >
          <Icon name={copied ? "check" : "content_copy"} className="text-[14px] align-middle" />
        </button>
        <button
          type="button"
          onClick={handleHide}
          className="wr-proxy-value__btn inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
          title="Hide again"
        >
          <Icon name="visibility_off" className="text-[14px] align-middle" />
        </button>
      </span>
    );
  }

  return (
    <span className={`inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 ${className}`}>
      <code
        data-testid="proxy-masked"
        className="wr-proxy-value__code min-w-0 max-w-full truncate rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-micro text-[var(--text-muted)] blur-[3px] select-none"
        title={hasAuth ? "Credentials hidden" : undefined}
      >
        {masked}
      </code>
      {hasAuth && <span className="shrink-0 text-micro text-[var(--text-muted)]">auth hidden</span>}
      {revealUrl && (
        <button
          type="button"
          onClick={() => { setError(""); setConfirmOpen(true); }}
          disabled={loading}
          className="wr-proxy-value__btn inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--accent)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
          title="Reveal full URL (audit-logged)"
        >
          <Icon name="visibility" className="text-[14px] align-middle" />
        </button>
      )}
      {error && <span role="alert" className="shrink-0 text-micro text-[var(--danger)]">{error}</span>}
      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmReveal}
        title="Reveal proxy URL?"
        message="This shows the full proxy URL including credentials, and the access is audit-logged."
        confirmText="Reveal"
        cancelText="Cancel"
        variant="danger"
      />
    </span>
  );
}

MaskedProxyValue.propTypes = {
  masked: PropTypes.string,
  revealUrl: PropTypes.string,
  hasAuth: PropTypes.bool,
  autoHideMs: PropTypes.number,
  className: PropTypes.string,
};
