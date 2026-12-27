"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Badge,
  Button,
  Icon,
  LoadFailedState,
  Loading,
} from "@/shared/components";
import { USAGE_SUPPORTED_PROVIDERS, USAGE_APIKEY_PROVIDERS } from "@/shared/constants/providers";
import {
  normalizeQuotas,
  remainingPercent,
  quotaTone,
  quotaFillVar,
  quotaUsedText,
  formatResetAt,
  providerDisplayName,
  connectionLabel,
  connectionSecondary,
} from "../../quota/quotaUtils";

const MAX_ROWS = 4;

function isEligible(conn) {
  if (!conn?.provider) return false;
  if (!USAGE_SUPPORTED_PROVIDERS.includes(conn.provider)) return false;
  const auth = String(conn.authType || "");
  return auth === "oauth" || USAGE_APIKEY_PROVIDERS.includes(conn.provider);
}

function QuotaBar({ quota }) {
  const remaining = remainingPercent(quota);
  const tone = quotaTone(remaining);
  const showBar = quota.unlimited !== true && remaining !== null;
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs font-medium text-[var(--text)]">{quota.name}</span>
        <span className="flex items-center gap-2">
          {quota.unlimited === true ? (
            <Badge tone="info" compact>Unlimited</Badge>
          ) : (
            <span className="data-text text-xs text-[var(--text-muted)]">
              {remaining === null ? "N/A" : `${remaining}% remaining`}
            </span>
          )}
        </span>
      </div>
      {showBar ? (
        <div
          role="progressbar"
          aria-label={`${quota.name} quota remaining`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={remaining}
          className="h-2 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--surface-muted)]"
        >
          <div
            className="h-full rounded-[var(--radius-pill)]"
            style={{ width: `${remaining}%`, backgroundColor: quotaFillVar(tone) }}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
        <span>{quotaUsedText(quota)}</span>
        <span>
          {quota.neverExpires
            ? "Never expires"
            : `Reset: ${quota.resetAt ? formatResetAt(quota.resetAt) : "Not recorded"}`}
        </span>
      </div>
    </li>
  );
}

export default function ProviderLimits() {
  const [connections, setConnections] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [quotaMap, setQuotaMap] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/providers?mode=full", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const list = Array.isArray(data?.connections) ? data.connections.filter(isEligible) : [];
      list.sort((a, b) => {
        const providerOrder = USAGE_SUPPORTED_PROVIDERS.indexOf(a.provider) - USAGE_SUPPORTED_PROVIDERS.indexOf(b.provider);
        if (providerOrder !== 0) return providerOrder;
        return connectionLabel(a).localeCompare(connectionLabel(b));
      });
      setConnections(list);
    } catch (err) {
      setError(err?.message || "network error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!connections || connections.length === 0) return undefined;
    let cancelled = false;
    const targets = connections.slice(0, MAX_ROWS);
    setQuotaMap(Object.fromEntries(targets.map((conn) => [conn.id, { loading: true, data: null, error: "" }])));

    targets.forEach(async (conn) => {
      try {
        const res = await fetch(`/api/usage/${conn.id}`, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        if (!cancelled) {
          setQuotaMap((prev) => ({ ...prev, [conn.id]: { loading: false, data, error: "" } }));
        }
      } catch (err) {
        if (!cancelled) {
          setQuotaMap((prev) => ({ ...prev, [conn.id]: { loading: false, data: null, error: err?.message || "network error" } }));
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [connections]);

  const visible = useMemo(() => (connections ? connections.slice(0, MAX_ROWS) : []), [connections]);

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title="Provider limits"
        count={connections ? connections.length : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon="refresh"
              aria-label="Refresh provider limits"
              title="Refresh provider limits"
              onClick={load}
              disabled={loading}
            />
            <Link
              href="/dashboard/quota"
              className="hit-target inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-control)] px-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)]"
            >
              Open quota
              <Icon name="arrow_forward" size={16} className="rtl:-scale-x-100" />
            </Link>
          </div>
        }
      />
      <PanelBody className="flex flex-col gap-3">
        {loading && connections === null ? <Loading label="Loading provider limits" rows={3} /> : null}

        {!loading && error && connections === null ? (
          <LoadFailedState
            title="Provider limits could not be loaded"
            message={`${error}. Retry to load quota capable accounts.`}
            onRetry={load}
            retrying={loading}
          />
        ) : null}

        {error && connections !== null ? (
          <LoadFailedState
            title="Provider limits refresh failed"
            message={`${error}. Showing the last loaded accounts.`}
            onRetry={load}
            retrying={loading}
          />
        ) : null}

        {connections !== null && connections.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="data_usage" size={22} />
            </span>
            <p className="m-0 text-sm font-semibold text-[var(--text)]">No quota capable provider accounts.</p>
            <p className="m-0 max-w-prose text-sm text-[var(--text-muted)]">
              Add an OAuth provider account to track usage limits here.
            </p>
          </div>
        ) : null}

        {visible.length > 0 ? (
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
            {visible.map((conn) => {
              const state = quotaMap[conn.id] || { loading: true, data: null, error: "" };
              const quotas = state.data ? normalizeQuotas(state.data) : [];
              const message = state.data?.message || "";
              const secondary = connectionSecondary(conn);
              return (
                <li key={conn.id} className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-[var(--text)]">{connectionLabel(conn)}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">
                        {providerDisplayName(conn.provider)}
                        {secondary ? `, ${secondary}` : ""}
                      </span>
                    </span>
                  </div>

                  {state.loading ? (
                    <div className="flex flex-col gap-1.5" role="status" aria-busy="true">
                      <span className="sr-only">Loading quota</span>
                      <div className="h-2 w-full rounded-[var(--radius-pill)] bg-[var(--surface-muted)]" />
                      <div className="h-3 w-1/2 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
                    </div>
                  ) : state.error ? (
                    <p className="m-0 text-xs text-[var(--danger)]">Usage unavailable: {state.error}</p>
                  ) : quotas.length > 0 ? (
                    <ul className="m-0 flex list-none flex-col gap-2 p-0">
                      {quotas.map((quota) => (
                        <QuotaBar key={quota.name} quota={quota} />
                      ))}
                    </ul>
                  ) : (
                    <p className="m-0 text-xs text-[var(--text-muted)]">
                      {message || "No quota limits reported for this account."}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}

        {connections && connections.length > MAX_ROWS ? (
          <p className="m-0 text-xs text-[var(--text-muted)]">
            Showing {MAX_ROWS} of {connections.length} quota capable accounts. Open quota for the full list.
          </p>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
