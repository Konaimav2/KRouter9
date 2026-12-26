"use client";

import Badge from "./Badge";
import { useState, useEffect } from "react";

export default function RequestLogger() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    fetchLogs();
  }, []);

  useEffect(() => {
    let interval;
    if (autoRefresh) {
      interval = setInterval(() => {
        fetchLogs(false);
      }, 3000);
    }
    return () => clearInterval(interval);
  }, [autoRefresh]);

  const fetchLogs = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const res = await fetch("/api/usage/request-logs");
      if (res.ok) {
        const data = await res.json();
        setLogs(data);
      }
    } catch (error) {
      console.error("Failed to fetch logs:", error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[var(--text)]">Request Logs</h2>
        <button
          type="button"
          role="switch"
          aria-checked={autoRefresh}
          onClick={() => setAutoRefresh(!autoRefresh)}
          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
        >
          <span>Auto Refresh (3s)</span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-[var(--radius-pill)] border transition-colors duration-[var(--duration-fast)] ${
              autoRefresh
                ? "border-[var(--accent)] bg-[var(--accent)]"
                : "border-[var(--border-strong)] bg-[var(--surface-muted)]"
            }`}
          >
            <span
              className={`inline-block size-4 rounded-full transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none ${
                autoRefresh
                  ? "translate-x-5 bg-[var(--on-accent)] rtl:-translate-x-5"
                  : "translate-x-1 bg-[var(--surface-raised)]"
              }`}
            />
          </span>
        </button>
      </div>

      <div className="log-surface overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)]">
        <div className="max-h-[600px] overflow-auto overscroll-contain">
          {loading && logs.length === 0 ? (
            <div role="status" aria-busy="true" className="p-8 text-center text-sm text-[var(--text-muted)]">
              Loading logs...
            </div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">No logs recorded yet.</div>
          ) : (
            <table className="w-full border-collapse whitespace-nowrap text-start data-text text-[13px]" aria-label="Request logs">
              <thead className="sticky top-0 z-10 bg-[var(--surface-muted)]">
                <tr>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-start text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">DateTime</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-start text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Model</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-start text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Provider</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-start text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Account</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-end text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">In</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-end text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Out</th>
                  <th scope="col" className="border-b border-[var(--border)] px-3 py-2 text-start text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {logs.map((log, i) => {
                  const parts = log.split(" | ");
                  if (parts.length < 7) return null;

                  const status = parts[6];
                  const isPending = status.includes("PENDING");
                  const isFailed = status.includes("FAILED");
                  const isSuccess = status.includes("OK");

                  return (
                    <tr
                      key={i}
                      className={`hover:bg-[var(--surface-hover)] ${isPending ? "bg-[var(--accent-wash)]" : ""}`}
                    >
                      <td className="px-3 py-1.5 text-[var(--text-muted)]">{parts[0]}</td>
                      <td className="px-3 py-1.5 font-medium text-[var(--text)]">{parts[1]}</td>
                      <td className="px-3 py-1.5">
                        <Badge variant="info" size="sm" className="font-mono">{parts[2]}</Badge>
                      </td>
                      <td className="max-w-[150px] truncate px-3 py-1.5 text-[var(--text-muted)]" title={parts[3]}>{parts[3]}</td>
                      <td className="px-3 py-1.5 text-end text-[var(--accent)]">{parts[4]}</td>
                      <td className="px-3 py-1.5 text-end text-[var(--success)]">{parts[5]}</td>
                      <td className="px-3 py-1.5">
                        <Badge variant={isSuccess ? "success" : isFailed ? "error" : isPending ? "warning" : "default"} size="sm" className="font-mono">
                          {status}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div className="text-micro text-[var(--text-muted)]">
        Logs are loaded from the request history database.
      </div>
    </div>
  );
}
