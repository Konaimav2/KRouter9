"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleCheck, CircleDashed, CircleX } from "lucide-react";
import Toggle from "@/shared/components/Toggle";
import LoadFailedState from "@/shared/components/LoadFailedState";

const classify = (status) => {
  const value = status.toLowerCase();
  if (/401|403|auth/.test(value)) return "auth-invalid";
  if (/refresh/.test(value)) return "refresh-invalid";
  if (/429|rate/.test(value)) return "ratelimited";
  if (/network|timeout|connect/.test(value)) return "network";
  return "unknown";
};

function parseLog(log, index) {
  const parts = String(log).split(" | ");
  if (parts.length < 7) return null;
  const status = parts.slice(6).join(" | ");
  const code = status.match(/\b[1-5]\d\d\b/)?.[0] || (status.includes("FAILED") ? classify(status) : "200");
  return {
    id: index,
    time: parts[0],
    model: parts[1],
    provider: parts[2],
    input: parts[4],
    output: parts[5],
    status,
    code,
    pending: status.includes("PENDING"),
    failed: status.includes("FAILED") || /^[45]/.test(code),
  };
}

// The error is cleared only by a successful load, so a persistent failure keeps
// the alert and its Retry mounted across the 3s auto-refresh polls.
export default function UsageLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [provider, setProvider] = useState("all");

  const fetchLogs = useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    try {
      const response = await fetch("/api/usage/request-logs");
      if (!response.ok) throw new Error(`Logs failed (${response.status})`);
      setLogs(await response.json());
      setError("");
    } catch {
      setError("Request logs could not be refreshed.");
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial loading intentionally starts when this tab mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchLogs(true);
  }, [fetchLogs]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => fetchLogs(false), 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchLogs]);

  const rows = useMemo(() => logs.map(parseLog).filter(Boolean), [logs]);
  const providers = [...new Set(rows.map((row) => row.provider))];
  const visible = rows.filter((row) =>
    (statusFilter === "all" || (statusFilter === "error" ? row.failed : !row.failed))
    && (provider === "all" || row.provider === provider)
    && `${row.time} ${row.model} ${row.provider} ${row.status}`.toLowerCase().includes(query.toLowerCase()),
  );

  return <section className="usage-panel flex min-w-0 flex-col">
    <header className="flex min-w-0 flex-wrap items-center gap-[var(--space-3)] border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] p-[var(--space-4)]">
      <div className="min-w-0">
        <h2 className="usage-panel__title">Request logs</h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">Latest {visible.length} of {rows.length} recorded calls.</p>
      </div>
      <label className="sr-only" htmlFor="request-search">Search requests</label>
      <input id="request-search" type="search" placeholder="Search requests" value={query} onChange={(event) => setQuery(event.target.value)} className="h-[var(--touch-min)] min-w-0 flex-1 basis-48 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm" />
      <label className="sr-only" htmlFor="status-filter">Status</label>
      <select id="status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-[var(--touch-min)] max-w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm">
        <option value="all">All status</option>
        <option value="success">Success</option>
        <option value="error">Errors</option>
      </select>
      <label className="sr-only" htmlFor="provider-filter">Provider</label>
      <select id="provider-filter" value={provider} onChange={(event) => setProvider(event.target.value)} className="h-[var(--touch-min)] max-w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm">
        <option value="all">All providers</option>
        {providers.map((item) => <option key={item}>{item}</option>)}
      </select>
      <Toggle size="sm" checked={autoRefresh} onChange={setAutoRefresh} label="Auto-refresh" description="Every 3s" />
    </header>
    {error && <div className="border-b border-[var(--border-subtle)] p-3">
      <LoadFailedState
        title="Request logs unavailable"
        message={rows.length ? `${error} Existing rows are still shown.` : `${error} No rows can be shown until a load succeeds.`}
        onRetry={() => fetchLogs(true)}
        retrying={loading}
      />
    </div>}
    <div className="usage-table-scroll overflow-x-auto" tabIndex={0} role="region" aria-label="Request logs table">
      <table className="usage-data-table usage-table w-full min-w-[760px] text-start">
        <thead className="text-[var(--text-muted)]">
          <tr>
            {["Time", "Status", "Model", "Token In", "Token Out"].map((label) => <th key={label} scope="col" className={`whitespace-nowrap border-b border-[var(--border-subtle)] px-3 py-2 ${label === "Token In" || label === "Token Out" ? "text-end" : "text-start"}`}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {loading && !rows.length ? (
            <tr aria-hidden="true"><td colSpan={5} className="h-40 bg-[var(--surface-muted)]" /></tr>
          ) : visible.length ? visible.map((row) => (
            <tr key={row.id} className="border-b border-[var(--border-subtle)]">
              <td className="px-3 py-2 font-mono tabular-nums text-[var(--text)]">{row.time}</td>
              <td className="px-3 py-2">
                <span className={`usage-pill ${row.failed ? "usage-pill--danger" : row.pending ? "usage-pill--info" : "usage-pill--success"}`}>
                  {row.failed ? <CircleX aria-hidden="true" size={14} /> : row.pending ? <CircleDashed aria-hidden="true" size={14} /> : <CircleCheck aria-hidden="true" size={14} />}
                  <span className="font-mono tabular-nums">{row.code}</span>
                </span>
                {row.failed && <span className="ms-2 text-xs text-[var(--text-muted)]">{classify(row.status)}</span>}
              </td>
              <td className="px-3 py-2">
                <code className="block break-all font-mono text-[var(--text)]">{row.model}</code>
                <span className="block text-xs text-[var(--text-muted)]">{row.provider}</span>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums">
                <span className="text-[var(--success)]">{`← ${row.input}`}</span>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums">
                <span className="text-[var(--danger)]">{`${row.output} →`}</span>
              </td>
            </tr>
          )) : error && !rows.length ? null : (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-[var(--text-muted)]">
                {query || statusFilter !== "all" || provider !== "all"
                  ? "No requests match these filters."
                  : "No request logs yet. Send a request through /v1 to create a log."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </section>;
}
