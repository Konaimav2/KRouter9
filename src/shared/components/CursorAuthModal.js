"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useId } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input } from "@/shared/components";

/**
 * Cursor Auth Modal
 * Auto-detect and import token from Cursor IDE's local SQLite database
 */
export default function CursorAuthModal({ isOpen, onSuccess, onClose }) {
  const [accessToken, setAccessToken] = useState("");
  const [machineId, setMachineId] = useState("");
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetected, setAutoDetected] = useState(false);
  const [windowsManual, setWindowsManual] = useState(false);
  const accessTokenId = useId();

  const runAutoDetect = async () => {
    setAutoDetecting(true);
    setError(null);
    setAutoDetected(false);
    setWindowsManual(false);

    try {
      const res = await fetch("/api/oauth/cursor/auto-import");
      const data = await res.json();

      if (data.found) {
        setAccessToken(data.accessToken);
        setMachineId(data.machineId);
        setAutoDetected(true);
      } else if (data.windowsManual) {
        setWindowsManual(true);
      } else {
        setError(data.error || "Could not auto-detect tokens");
      }
    } catch (err) {
      setError("Failed to auto-detect tokens");
    } finally {
      setAutoDetecting(false);
    }
  };

  // Auto-detect tokens when modal opens
  useEffect(() => {
    if (!isOpen) return;
    runAutoDetect();
  }, [isOpen]);

  const handleImportToken = async () => {
    if (!accessToken.trim()) {
      setError("Please enter an access token");
      return;
    }

    if (!machineId.trim()) {
      setError("Please enter a machine ID");
      return;
    }

    setImporting(true);
    setError(null);

    try {
      const res = await fetch("/api/oauth/cursor/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: accessToken.trim(),
          machineId: machineId.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Import failed");
      }

      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Connect Cursor IDE" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {/* Auto-detecting state */}
        {autoDetecting && (
          <div className="flex flex-col items-center py-6 text-center" role="status" aria-live="polite">
            <div className="mb-4 flex size-16 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--accent-pill-bg)]">
              <Icon name="progress_activity" size={28} className="wr-spinner text-[var(--accent)] motion-reduce:hidden" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-[var(--text)]">Auto-detecting tokens...</h3>
            <p className="text-sm text-[var(--text-muted)]">
              Reading from Cursor IDE database
            </p>
          </div>
        )}

        {/* Form (shown after auto-detect completes) */}
        {!autoDetecting && (
          <>
            {/* Success message if auto-detected */}
            {autoDetected && (
              <div className="rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-pill-bg)] p-3">
                <div className="flex gap-2">
                  <Icon name="check_circle" className="shrink-0 text-[var(--success)]" />
                  <p className="min-w-0 text-sm text-[var(--text)]">
                    Tokens auto-detected from Cursor IDE successfully!
                  </p>
                </div>
              </div>
            )}

            {/* Windows manual instructions */}
            {windowsManual && (
              <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-pill-bg)] p-3">
                <div className="flex items-center gap-2">
                  <Icon name="info" className="shrink-0 text-[var(--warning)]" />
                  <p className="min-w-0 text-sm font-medium text-[var(--text)]">
                    Could not read Cursor database automatically.
                  </p>
                </div>
                <p className="text-xs leading-5 text-[var(--text-muted)]">
                  Make sure Cursor IDE has been opened at least once, then click <strong className="font-semibold text-[var(--text)]">Retry</strong>. If the problem persists, paste your tokens manually below.
                </p>
                <Button onClick={runAutoDetect} variant="secondary" fullWidth>
                  Retry
                </Button>
              </div>
            )}

            {/* Info message if not auto-detected */}
            {!autoDetected && !windowsManual && !error && (
              <div className="rounded-[var(--radius-control)] border border-[var(--info)] bg-[var(--info-pill-bg)] p-3">
                <div className="flex gap-2">
                  <Icon name="info" className="shrink-0 text-[var(--info)]" />
                  <p className="min-w-0 text-sm text-[var(--text)]">
                    Cursor IDE not detected. Please paste your tokens manually.
                  </p>
                </div>
              </div>
            )}

            {/* Access Token Input */}
            <div className="flex flex-col gap-2">
              <label htmlFor={accessTokenId} className="text-sm font-medium text-[var(--text)]">
                Access Token <span aria-hidden="true" className="text-[var(--danger)]">*</span>
              </label>
              <textarea
                id={accessTokenId}
                required
                aria-required="true"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Access token will be auto-filled..."
                rows={3}
                className="wr-field min-h-24 w-full resize-none rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 font-mono text-[16px] leading-6 text-[var(--text)] placeholder:text-[var(--input-placeholder)] transition-colors duration-[var(--duration-fast)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] sm:text-[13px] sm:leading-[18px]"
              />
            </div>

            {/* Machine ID Input */}
            <Input
              label="Machine ID"
              required
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              placeholder="Machine ID will be auto-filled..."
              inputClassName="font-mono"
            />

            {/* Error Display */}
            {error && (
              <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] p-3">
                <p className="text-sm text-[var(--danger)]">{error}</p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex gap-2">
              <Button
                onClick={handleImportToken}
                fullWidth
                disabled={importing || !accessToken.trim() || !machineId.trim()}
              >
                {importing ? "Importing..." : "Import Token"}
              </Button>
              <Button onClick={onClose} variant="ghost" fullWidth>
                Cancel
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

CursorAuthModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onSuccess: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
