"use client";

/**
 * OpencodeModelStatusCard — "is this free model still in service?"
 *
 * Upstream retires free models without warning (and can keep serving an id that its own
 * catalog omits). The static retirement table loads immediately; the live probe is an
 * explicit action because it costs one tiny upstream request per model.
 */

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/shared/components";

const STATE_BADGE = {
  live: { variant: "success", label: "Available" },
  retired: { variant: "error", label: "Retired" },
  "not-free": { variant: "warning", label: "No longer free" },
  unknown: { variant: "default", label: "Unknown" },
};

const STATUS_URL = "/api/providers/opencode-free/status";

export default function OpencodeModelStatusCard() {
  const [known, setKnown] = useState(null);
  const [live, setLive] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(STATUS_URL, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { results: [] }))
      .then((data) => {
        if (!cancelled) setKnown(Array.isArray(data.results) ? data.results : []);
      })
      .catch(() => {
        if (!cancelled) setKnown([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const runCheck = useCallback(async () => {
    setChecking(true);
    setError("");
    try {
      const res = await fetch(STATUS_URL, { method: "POST", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || `Check failed (${res.status})`);
        return;
      }
      setLive(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setError(err?.message || "Check failed");
    } finally {
      setChecking(false);
    }
  }, []);

  const rows = live || known || [];
  const summary = live
    ? live.reduce((acc, row) => {
        acc[row.state] = (acc[row.state] || 0) + 1;
        return acc;
      }, {})
    : null;

  return (
    <section className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]">
      <header className="flex min-h-14 flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[var(--text)]">Model status</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Free model ids can be retired without notice. Check which ids upstream still
            serves, still serves for free, or has retired.
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon={checking ? "progress_activity" : "health_and_safety"}
          onClick={runCheck}
          disabled={checking}
        >
          {checking ? "Checking…" : "Check models"}
        </Button>
      </header>

      <div className="flex flex-col gap-3 px-4 py-3">
        {error && (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {summary && (
          <div role="group" className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Model status summary">
            {[["Available", summary.live || 0], ["Retired", summary.retired || 0], ["No longer free", summary["not-free"] || 0], ["Unknown", summary.unknown || 0]].map(([label, count]) => (
              <div key={label} className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
                <span className="block text-micro uppercase tracking-[0.04em] text-[var(--text-muted)]">{label}</span>
                <span className="font-mono text-data tabular-nums text-[var(--text)]">{count}</span>
              </div>
            ))}
          </div>
        )}

        {rows.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">
            {known === null ? "Loading known retirements…" : "No retired ids recorded. Run a check."}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {rows.map((row) => {
              const badge = STATE_BADGE[row.state] || STATE_BADGE.unknown;
              return (
                <li key={row.model} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-[var(--text)]">{row.model}</span>
                    {row.replacement && (
                      <span className="ms-2 text-micro text-[var(--text-muted)]">use {row.replacement}</span>
                    )}
                  </div>
                  <Badge variant={badge.variant} size="sm">
                    {badge.label}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
