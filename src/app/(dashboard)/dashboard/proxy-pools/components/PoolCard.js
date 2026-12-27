"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Badge,
  Button,
  CopyButton,
  ConfirmModal,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

const TYPE_LABELS = {
  http: "HTTP proxy",
  vercel: "Vercel relay",
  cloudflare: "Cloudflare relay",
  deno: "Deno relay",
};

function formatWhen(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Not recorded";
}

function healthBadge(pool) {
  if (pool.testStatus === "active") return <Badge tone="success" dot>Healthy</Badge>;
  if (pool.testStatus === "error") return <Badge tone="danger" dot>Test failed</Badge>;
  return <Badge tone="neutral" dot>{pool.lastTestedAt ? "Untested" : "Not tested"}</Badge>;
}

export default function PoolCard({ pool, freeLaneProviders = [], onEdit, onDelete, onChanged }) {
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState("");
  const [revealOpen, setRevealOpen] = useState(false);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealed, setRevealed] = useState("");
  const [revealError, setRevealError] = useState("");

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  useEffect(() => {
    if (!revealed) return undefined;
    const timer = setTimeout(() => setRevealed(""), 30000);
    return () => clearTimeout(timer);
  }, [revealed]);

  const handleTest = async () => {
    setTesting(true);
    setTestError("");
    try {
      const res = await fetch(`/api/proxy-pools/${pool.id}/test`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Test failed (HTTP ${res.status}).`;
        setTestError(message);
        errorToast(message, `${pool.name} test failed`);
        return;
      }
      if (data.ok) {
        successToast(`${pool.name} responded in ${data.elapsedMs ?? 0} ms.`, "Proxy test passed");
      } else {
        const message = data.error || `Test failed with status ${data.status ?? "unknown"}.`;
        setTestError(message);
        errorToast(message, `${pool.name} test failed`);
      }
      onChanged?.();
    } catch (error) {
      const message = `Test failed: ${error?.message || "network error"}.`;
      setTestError(message);
      errorToast(message, `${pool.name} test failed`);
    } finally {
      setTesting(false);
    }
  };

  const handleReveal = async () => {
    setRevealLoading(true);
    setRevealError("");
    try {
      const res = await fetch(`/api/proxy-pools/${pool.id}/reveal?confirm=true`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Reveal failed (HTTP ${res.status}).`;
        setRevealError(message);
        errorToast(message, "Proxy URL not revealed");
        setRevealOpen(false);
        return;
      }
      setRevealed(data.proxyUrl || "");
      setRevealOpen(false);
    } catch (error) {
      const message = `Reveal failed: ${error?.message || "network error"}.`;
      setRevealError(message);
      errorToast(message, "Proxy URL not revealed");
      setRevealOpen(false);
    } finally {
      setRevealLoading(false);
    }
  };

  return (
    <Panel className="flex min-w-0 flex-col">
      <PanelHeader
        title={pool.name}
        actions={
          <>
            <Badge tone={pool.isActive === false ? "neutral" : "success"} dot>
              {pool.isActive === false ? "Disabled" : "Enabled"}
            </Badge>
            {healthBadge(pool)}
          </>
        }
      />
      <PanelBody className="flex min-w-0 flex-1 flex-col gap-4">
        <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Type</dt>
            <dd className="m-0 mt-1 text-sm text-[var(--text)]">{TYPE_LABELS[pool.type] || pool.type || "N/A"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Bound connections</dt>
            <dd className="data-text m-0 mt-1 text-[13px] text-[var(--text)]">
              {pool.boundConnectionCount == null ? "N/A" : pool.boundConnectionCount}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Endpoint</dt>
            <dd className="m-0 mt-1 flex flex-wrap items-center gap-2">
              <code className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-0.5 text-[13px] text-[var(--text)]">
                {pool.proxyUrlMasked || "N/A"}
              </code>
              {pool.hasProxyAuth ? <Badge tone="info" dot>Credentials set</Badge> : null}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">No-proxy list</dt>
            <dd className="m-0 mt-1 text-sm text-[var(--text)]">{pool.noProxy ? "Configured (hidden)" : "None"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Free-lane bindings</dt>
            <dd className="m-0 mt-1 text-sm text-[var(--text)]">
              {freeLaneProviders.length > 0 ? freeLaneProviders.join(", ") : "None"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Last tested</dt>
            <dd className="m-0 mt-1 text-sm text-[var(--text)]">{formatWhen(pool.lastTestedAt)}</dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs font-medium text-[var(--text-muted)]">Strict pool binding</dt>
            <dd className="m-0 mt-1 text-sm text-[var(--text)]">
              {pool.strictProxy ? "On, no direct fallback when the proxy fails" : "Off, direct fallback allowed"}
            </dd>
          </div>
          {pool.lastError ? (
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-xs font-medium text-[var(--text-muted)]">Last error</dt>
              <dd className="m-0 mt-1 break-words text-sm text-[var(--danger)]">{pool.lastError}</dd>
            </div>
          ) : null}
        </dl>

        {revealed ? (
          <div className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--text-muted)]">Revealed URL hides automatically after 30 seconds.</span>
              <div className="flex items-center gap-1">
                <CopyButton value={revealed} label="Copy URL" ariaLabel="Copy revealed proxy URL" />
                <Button variant="ghost" size="sm" onClick={() => setRevealed("")}>
                  Hide
                </Button>
              </div>
            </div>
            <pre className="code-surface data-text m-0 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--radius-compact)] border border-[var(--border)] p-3 text-[13px]">
              {revealed}
            </pre>
          </div>
        ) : null}

        {testError ? (
          <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
            {testError}
          </p>
        ) : null}
        {revealError ? (
          <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
            {revealError}
          </p>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
          <Button variant="secondary" size="sm" icon="network_check" onClick={handleTest} disabled={testing}>
            {testing ? "Testing..." : "Test"}
          </Button>
          <Button variant="ghost" size="sm" icon="visibility" onClick={() => setRevealOpen(true)}>
            Reveal URL
          </Button>
          <Button variant="ghost" size="sm" icon="edit" onClick={() => onEdit?.(pool)}>
            Edit
          </Button>
          <Button variant="danger-ghost" size="sm" icon="delete" onClick={() => onDelete?.(pool)}>
            Delete
          </Button>
        </div>
      </PanelBody>

      <ConfirmModal
        open={revealOpen}
        onClose={() => {
          if (!revealLoading) setRevealOpen(false);
        }}
        onConfirm={handleReveal}
        title={`Reveal endpoint for ${pool.name}`}
        message="The full proxy URL may include credentials. The reveal is recorded in the audit log and rate limited. The URL hides again after 30 seconds."
        confirmLabel="Reveal URL"
        confirming={revealLoading}
      />
    </Panel>
  );
}

PoolCard.propTypes = {
  pool: PropTypes.object.isRequired,
  freeLaneProviders: PropTypes.array,
  onEdit: PropTypes.func,
  onDelete: PropTypes.func,
  onChanged: PropTypes.func,
};
