"use client";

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
  cn,
} from "@/shared/components";

function clean(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === "" || text === "-" ? null : text;
}

function parseLogLine(line, index) {
  const parts = String(line ?? "").split("|").map((part) => part.trim());
  return {
    key: index,
    timestamp: clean(parts[0]),
    model: clean(parts[1]),
    provider: clean(parts[2]),
    account: clean(parts[3]),
    sent: clean(parts[4]),
    received: clean(parts[5]),
    cost: clean(parts[6]),
    status: clean(parts[7]),
  };
}

function statusTone(status) {
  if (!status) return "neutral";
  const value = status.toLowerCase();
  if (value === "success" || value === "ok" || value === "200") return "success";
  if (value.includes("rate") || value === "429") return "warning";
  if (value.includes("error") || value.includes("fail") || value.startsWith("5") || value.startsWith("4")) return "danger";
  return "neutral";
}

const COLUMNS = [
  { key: "timestamp", label: "Timestamp", sticky: true },
  { key: "model", label: "Model" },
  { key: "provider", label: "Provider" },
  { key: "account", label: "Account" },
  { key: "sent", label: "Sent", numeric: true },
  { key: "received", label: "Received", numeric: true },
  { key: "cost", label: "Cost", numeric: true },
  { key: "status", label: "Status" },
];

export default function UsageLogs() {
  const [logs, setLogs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/usage/request-logs", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      if (!Array.isArray(data)) throw new Error("Unexpected logs response");
      setLogs(data);
      setError("");
      setLastUpdated(Date.now());
    } catch (err) {
      setError(err?.message || "network error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Initial read plus the 3 second poll fallback used by the request log.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [load]);

  const rows = useMemo(() => (Array.isArray(logs) ? logs.map(parseLogLine) : []), [logs]);

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title="Request logs"
        count={!loading && !error ? rows.length : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastUpdated ? (
              <span className="text-xs text-[var(--text-muted)]">
                Updated {new Date(lastUpdated).toLocaleTimeString()}
              </span>
            ) : null}
            <Button variant="secondary" size="sm" icon="refresh" onClick={load} disabled={refreshing}>
              {refreshing ? "Refreshing..." : "Refresh"}
            </Button>
          </div>
        }
      />
      {loading && logs === null ? (
        <PanelBody>
          <Loading label="Loading request logs" rows={5} />
        </PanelBody>
      ) : null}
      {!loading && error && logs === null ? (
        <PanelBody>
          <LoadFailedState
            title="Request logs could not be loaded"
            message={`${error}. Retry to load the request log.`}
            onRetry={load}
            retrying={refreshing}
          />
        </PanelBody>
      ) : null}
      {logs !== null ? (
        <>
          {error ? (
            <div className="p-4">
              <LoadFailedState
                title="Log refresh failed"
                message={`${error}. Showing logs from ${lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : "the last successful read"}.`}
                onRetry={load}
                retrying={refreshing}
              />
            </div>
          ) : null}
          {rows.length === 0 ? (
            <PanelBody className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <Icon name="receipt_long" size={22} />
              </span>
              <p className="m-0 text-sm font-semibold text-[var(--text)]">No request logs recorded yet.</p>
              <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
                The gateway appends one line here for every completed request.
              </p>
              <Button variant="secondary" size="sm" icon="refresh" onClick={load}>
                Refresh
              </Button>
            </PanelBody>
          ) : (
            <div
              className="max-h-[32rem] max-w-full overflow-auto"
              role="region"
              aria-label="Request log table"
              tabIndex={0}
            >
              <table className="w-full min-w-[860px] border-collapse text-start text-[13px]">
                <thead>
                  <tr>
                    {COLUMNS.map((col, index) => (
                      <th
                        key={col.key}
                        scope="col"
                        className={cn(
                          "sticky top-0 z-10 whitespace-nowrap border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-start font-medium text-[var(--text-muted)]",
                          col.numeric && "text-end",
                          index === 0 && "min-[480px]:sticky min-[480px]:start-0 z-20"
                        )}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.key}
                      className="group border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-hover)]"
                    >
                      <td className="whitespace-nowrap bg-[var(--surface)] px-3 py-2 align-middle data-text text-[var(--text-muted)] group-hover:bg-[var(--surface-hover)] min-[480px]:sticky min-[480px]:start-0 z-10">
                        {row.timestamp || "Not recorded"}
                      </td>
                      <td className="max-w-[14rem] truncate px-3 py-2 align-middle" title={row.model || undefined}>
                        {row.model || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        {row.provider || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="max-w-[12rem] truncate px-3 py-2 align-middle" title={row.account || undefined}>
                        {row.account || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="data-text px-3 py-2 text-end align-middle">
                        {row.sent || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="data-text px-3 py-2 text-end align-middle">
                        {row.received || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="data-text px-3 py-2 text-end align-middle">
                        {row.cost || <span className="text-[var(--text-muted)]">N/A</span>}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        {row.status ? (
                          <Badge tone={statusTone(row.status)} dot>
                            {row.status}
                          </Badge>
                        ) : (
                          <span className="text-[var(--text-muted)]">N/A</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </Panel>
  );
}
