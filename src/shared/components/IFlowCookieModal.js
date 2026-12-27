"use client";

import Icon from "@/shared/components/Icon";
import { useState, useId } from "react";
import PropTypes from "prop-types";
import { Modal, Button } from "@/shared/components";

/**
 * iFlow Cookie Authentication Modal
 * User pastes browser cookie to get fresh API key
 */
export default function IFlowCookieModal({ isOpen, onSuccess, onClose }) {
  const fieldId = useId();
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async () => {
    if (!cookie.trim()) {
      setError("Please paste your cookie");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/oauth/iflow/cookie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookie: cookie.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }

      setSuccess(true);
      setTimeout(() => {
        onSuccess?.();
        handleClose();
      }, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setCookie("");
    setError(null);
    setSuccess(false);
    onClose?.();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="iFlow Cookie Authentication">
      <div className="space-y-4">
        {success ? (
          <div role="status" className="py-8 text-center">
            <div className="wr-auth-icon-well mx-auto mb-4 grid size-16 place-items-center rounded-full bg-[var(--success-wash)]">
              <Icon name="check_circle" size={28} className="text-[var(--success)]" />
            </div>
            <p className="text-lg font-medium text-[var(--text)]">Authentication Successful!</p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">Fresh API key obtained</p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-sm text-[var(--text-muted)]">
                To get a fresh API key, paste your browser cookie from{" "}
                <a
                  href="https://platform.iflow.cn"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="wr-auth-link text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-hover)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
                >
                  platform.iflow.cn
                </a>
              </p>
              <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs">
                <p className="font-medium text-[var(--text)]">How to get cookie:</p>
                <ol className="list-inside list-decimal space-y-1 text-[var(--text-muted)]">
                  <li>Open platform.iflow.cn in your browser</li>
                  <li>Login to your account</li>
                  <li>Open DevTools (F12) → Application/Storage → Cookies</li>
                  <li>Copy the entire cookie string (must include BXAuth)</li>
                  <li>Paste it below</li>
                </ol>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`${fieldId}-cookie`}
                className="block text-sm font-medium text-[var(--text)]"
              >
                Cookie String
              </label>
              <textarea
                id={`${fieldId}-cookie`}
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                placeholder="BXAuth=xxx; ..."
                className="wr-auth-textarea w-full resize-none rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 text-[16px] text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                rows={4}
                disabled={loading}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="wr-auth-callout wr-auth-callout--danger flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
              >
                <Icon name="error" className="mt-0.5 shrink-0 text-[var(--danger)]" />
                <p className="min-w-0 flex-1 text-sm break-words text-[var(--danger)]">{error}</p>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <Button variant="secondary" onClick={handleClose} disabled={loading} fullWidth>
                Cancel
              </Button>
              <Button onClick={handleSubmit} loading={loading} fullWidth>
                Authenticate
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

IFlowCookieModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onSuccess: PropTypes.func,
  onClose: PropTypes.func,
};
