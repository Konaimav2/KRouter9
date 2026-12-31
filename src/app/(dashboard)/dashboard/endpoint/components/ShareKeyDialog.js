"use client";

import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import Icon from "@/shared/components/Icon";
import { Button, Input } from "@/shared/components";
import Drawer from "@/shared/components/Drawer";
import { ConfirmDialog } from "@/shared/components/overlays";

function isoToLocalInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Expiry must be a valid date and time");
  if (date.getTime() <= Date.now()) throw new Error("Expiry must be in the future");
  return date.toISOString();
}

function formatDate(iso) {
  if (!iso) return "Never";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "Never" : date.toLocaleString();
}

export default function ShareKeyDialog({ apiKey, onClose }) {
  const [loading, setLoading] = useState(true);
  const [share, setShare] = useState(null);
  const [note, setNote] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState(false);

  const applyShare = useCallback((nextShare) => {
    setShare(nextShare || null);
    setNote(nextShare?.note || "");
    setExpiresAt(isoToLocalInput(nextShare?.expiresAt || ""));
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!apiKey?.id) return;
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/keys/${encodeURIComponent(apiKey.id)}/share`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to load share link");
        if (!cancelled) applyShare(data.share || null);
      } catch (e) {
        if (!cancelled) setError(e.message || "Failed to load share link");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [apiKey?.id, applyShare]);

  const saveLink = async () => {
    if (!apiKey?.id) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(apiKey.id)}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note, expiresAt: localInputToIso(expiresAt) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save share link");
      applyShare(data.share || null);
    } catch (e) {
      setError(e.message || "Failed to save share link");
    } finally {
      setSaving(false);
    }
  };

  const regenerateLink = async () => {
    if (!apiKey?.id) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(apiKey.id)}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note, expiresAt: localInputToIso(expiresAt), regenerate: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to regenerate share link");
      applyShare(data.share || null);
    } catch (e) {
      setError(e.message || "Failed to regenerate share link");
    } finally {
      setSaving(false);
    }
  };

  const revokeLink = async () => {
    if (!apiKey?.id) return;
    setRevoking(true);
    setError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(apiKey.id)}/share`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to revoke share link");
      setShare(null);
      setRevokeConfirm(false);
    } catch (e) {
      setError(e.message || "Failed to revoke share link");
    } finally {
      setRevoking(false);
    }
  };

  const copyLink = async () => {
    if (!share?.url) return;
    try {
      await navigator.clipboard.writeText(share.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Select the link and copy it manually.");
    }
  };

  const active = apiKey?.isActive !== false;

  return (
    <>
      <Drawer
        isOpen={!!apiKey}
        title={apiKey ? `Share key “${apiKey.name}”` : "Share key"}
        onClose={onClose}
        width="lg"
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-control)] border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[var(--warning-wash)] p-3 text-sm text-[var(--text)]">
            <p className="m-0 font-semibold text-[var(--warning)]">Anyone with this link can see and use the key</p>
            <p className="mb-0 mt-1 text-[var(--text-muted)]">The link reveals the raw gateway key. Revoke it immediately if it was shared by mistake.</p>
          </div>
          {!active ? (
            <p className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm text-[var(--text-muted)]">This key is paused. Share recipients will be rejected until you resume it.</p>
          ) : null}
          {loading ? (
            <p className="text-sm text-[var(--text-muted)]">Loading share link…</p>
          ) : (
            <>
              {share ? (
                <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                  <div>
                    <p className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Share URL</p>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        readOnly
                        value={share.url || ""}
                        aria-label="Share URL"
                        className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--text)]"
                        onFocus={(event) => event.target.select()}
                      />
                      <Button variant="secondary" icon={copied ? "check" : "content_copy"} onClick={copyLink}>
                        {copied ? "Copied" : "Copy link"}
                      </Button>
                    </div>
                  </div>
                  <dl className="m-0 grid gap-2 text-xs sm:grid-cols-2">
                    <div><dt className="text-[var(--text-muted)]">Created</dt><dd className="m-0 mt-0.5 text-[var(--text)]">{formatDate(share.createdAt)}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Expires</dt><dd className="m-0 mt-0.5 text-[var(--text)]">{formatDate(share.expiresAt)}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Last viewed</dt><dd className="m-0 mt-0.5 text-[var(--text)]">{share.lastViewedAt ? formatDate(share.lastViewedAt) : "Never"}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Status</dt><dd className="m-0 mt-0.5 text-[var(--text)]">{share.expired ? "Expired" : "Active"}</dd></div>
                  </dl>
                </div>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">No share link yet. Create one to hand this key to another person.</p>
              )}

              <Input
                label="Note for recipient (optional)"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="e.g. For the staging coding agent"
              />
              <Input
                label="Link expires at (optional)"
                type="datetime-local"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
                hint="Recipients receive an “expired” response after this time."
              />
              {error ? <p className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3 text-sm text-[var(--danger)]" role="alert">{error}</p> : null}
            </>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {share ? (
              <>
                <Button variant="secondary" onClick={regenerateLink} disabled={saving}>Regenerate</Button>
                <Button variant="danger" onClick={() => setRevokeConfirm(true)} disabled={revoking}>Revoke link</Button>
              </>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={onClose}>Close</Button>
            <Button onClick={saveLink} disabled={saving || loading}>{saving ? "Saving..." : share ? "Save changes" : "Create share link"}</Button>
          </div>
        </div>
      </Drawer>
      <ConfirmDialog
        open={revokeConfirm}
        onCancel={() => setRevokeConfirm(false)}
        onConfirm={revokeLink}
        title="Revoke this share link?"
        description="The link will stop working immediately. Existing recipients using the key itself are unaffected."
        actionLabel={revoking ? "Revoking..." : "Revoke link"}
        cancelLabel="Cancel"
        destructive
      />
    </>
  );
}

ShareKeyDialog.propTypes = {
  apiKey: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    isActive: PropTypes.bool,
  }),
  onClose: PropTypes.func.isRequired,
};
