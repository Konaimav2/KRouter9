"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { aggregatePerKey } from "./usageMeta.js";

const fmt = (value) => new Intl.NumberFormat().format(Number(value) || 0);
const fmtTime = (value) => value ? new Date(value).toLocaleString() : "Not recorded";

function Metric({ label, value, tone = "" }) {
  return <div className="min-w-0 bg-[var(--surface)] p-[var(--space-3)]">
    <dt className="text-xs text-[var(--text-muted)]">{label}</dt>
    <dd className={`mt-1 break-all font-mono text-lg tabular-nums ${tone}`}>{value}</dd>
  </div>;
}

export default function PerKeyUsageSection({ period, scopeQuery }) {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [dimension, setDimension] = useState("provider");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const requestId = useRef(0);
  const queryParams = scopeQuery || new URLSearchParams({ period }).toString();

  const fetchRows = useCallback(async (signal) => {
    const request = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/usage/stats?${queryParams}`, { signal });
      if (!response.ok) throw new Error(`Per-key usage failed (${response.status})`);
      const next = aggregatePerKey((await response.json())?.byApiKey);
      if (signal.aborted || request !== requestId.current) return;
      setLoaded(true);
      setRows(next);
      setSelected((current) => next.some((row) => row.keyName === current) ? current : next[0]?.keyName || "");
    } catch (fetchError) {
      if (!signal.aborted && request === requestId.current && fetchError?.name !== "AbortError") {
        setError(fetchError?.message || "Failed to load per-key usage.");
      }
    } finally {
      if (!signal.aborted && request === requestId.current) setLoading(false);
    }
  }, [queryParams]);

  useEffect(() => {
    const controller = new AbortController();
    // Data loading intentionally follows the selected period.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRows(controller.signal);
    return () => controller.abort();
  }, [fetchRows]);

  const visibleRows = useMemo(
    () => rows.filter((row) => row.keyName.toLowerCase().includes(query.toLowerCase())),
    [query, rows],
  );
  const row = rows.find((item) => item.keyName === selected);
  const groups = useMemo(() => {
    const map = new Map();
    for (const point of row?.series || []) {
      const key = dimension === "provider" ? point.provider : point.model;
      const aggregate = map.get(key) || { key, requests: 0, totalTokens: 0 };
      aggregate.requests += point.requests;
      aggregate.totalTokens += point.totalTokens;
      map.set(key, aggregate);
    }
    return [...map.values()].sort((a, b) => b.totalTokens - a.totalTokens);
  }, [dimension, row]);

  const retry = () => fetchRows(new AbortController().signal);
  const peakTokens = Math.max(1, ...(row?.series || []).map((point) => point.totalTokens || 0));

  if (loading && !loaded && !rows.length) {
    return <section className="usage-panel">
      <header className="usage-panel__header"><h2 className="usage-panel__title">Keys</h2></header>
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading API-key usage</span>
        <div aria-hidden="true" className="h-72 bg-[var(--surface-muted)]" />
      </div>
    </section>;
  }

  if (!rows.length && error) {
    return <section role="alert" className="usage-panel p-4">
      <h2 className="usage-panel__title">Keys</h2>
      <p className="mt-2 text-sm text-[var(--danger)]">API-key usage could not be loaded.</p>
      <button type="button" className="mt-2 inline-flex min-h-[var(--touch-min)] items-center px-2 text-sm font-semibold text-[var(--accent)] underline" onClick={retry}>Retry</button>
    </section>;
  }

  if (!rows.length) {
    return <section className="usage-panel">
      <header className="usage-panel__header">
        <h2 className="usage-panel__title">{loading ? "Refreshing API-key usage…" : "No API keys"}</h2>
      </header>
      <div className="usage-empty">
        <p className="text-sm text-[var(--text-muted)]">Create a named key to measure usage by credential.</p>
        <a href="/dashboard/api-keys" className="inline-flex min-h-[var(--touch-min)] items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">Create API key</a>
      </div>
    </section>;
  }

  return <section className="usage-panel grid min-w-0 overflow-hidden lg:grid-cols-[320px_minmax(0,1fr)]">
    <aside className="min-w-0 border-b border-[var(--border-subtle)] lg:border-b-0 lg:border-e">
      <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] p-[var(--space-4)]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="usage-panel__title">Keys</h2>
          <span className="font-mono text-micro tabular-nums text-[var(--text-muted)]">{rows.length}</span>
          {loading && <span role="status" className="text-xs text-[var(--text-muted)]">Refreshing…</span>}
        </div>
        <label htmlFor="key-search" className="sr-only">Search API keys</label>
        <input id="key-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search API keys" className="h-[var(--touch-min)] w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm" />
        <label htmlFor="mobile-key" className="sr-only">Choose API key</label>
        <select id="mobile-key" value={selected} onChange={(event) => setSelected(event.target.value)} className="h-[var(--touch-min)] w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm lg:hidden">
          {visibleRows.map((item) => <option key={item.keyName}>{item.keyName}</option>)}
        </select>
      </div>
      <div className="hidden max-h-[420px] overflow-y-auto lg:block" role="list" aria-label="API keys">
        {visibleRows.map((item) => <button key={item.keyName} type="button" role="listitem" onClick={() => setSelected(item.keyName)} aria-pressed={selected === item.keyName} className={`flex w-full flex-col gap-1 border-t border-[var(--border-subtle)] px-4 py-3 text-start hover:bg-[var(--surface-hover)] ${selected === item.keyName ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text)]"}`}>
          <span className="min-w-0 break-words text-sm font-semibold">{item.keyName}</span>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">{fmt(item.requests)} requests · ${(item.cost || 0).toFixed(2)}</span>
        </button>)}
      </div>
    </aside>

    <div className="flex min-w-0 flex-col gap-0">
      {error && <div role="alert" className="m-4 mb-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--danger-wash)] p-3 text-sm text-[var(--danger)]">API-key usage could not be loaded. Aggregate Usage remains available. <button type="button" className="inline-flex min-h-[var(--touch-min)] items-center px-2 font-semibold underline" onClick={retry}>Retry</button></div>}
      {row && <>
        <header className="flex min-w-0 flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] p-[var(--space-4)]">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-semibold text-[var(--text)]">{row.keyName}</h2>
            <code className="break-all font-mono text-xs text-[var(--text-muted)]">{row.apiKeyMasked || "Masked key unavailable"}</code>
          </div>
          <a href="/dashboard/api-keys" className="inline-flex min-h-[var(--touch-min)] items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">Manage key</a>
        </header>

        <div className="p-[var(--space-4)]">
          <dl className="usage-metrics">
            <Metric label="Requests" value={fmt(row.requests)} />
            <Metric label="Token In" value={`← ${fmt(row.promptTokens)}`} tone="text-[var(--success)]" />
            <Metric label="Cached" value={fmt(row.cachedTokens)} />
            <Metric label="Token Out" value={`${fmt(row.completionTokens)} →`} tone="text-[var(--danger)]" />
            <Metric label="Estimated cost" value={`$${(row.cost || 0).toFixed(2)}`} />
          </dl>

          <section className="mt-6" aria-labelledby="per-key-trend-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="per-key-trend-title" className="text-sm font-semibold text-[var(--text)]">Trend</h3>
              <span className="font-mono text-micro tabular-nums text-[var(--text-muted)]">{row.series.length} points</span>
            </div>
            <div role="img" aria-label={`Usage trend for ${row.keyName}`} className="mt-2 flex h-40 items-end gap-2 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
              {row.series.map((point, index) => <div key={`${point.provider}-${point.model}-${index}`} title={`${point.model}: ${point.totalTokens} tokens`} className="min-w-0 flex-1 rounded-t-[var(--radius-compact)] bg-[var(--chart-1)]" style={{ height: `${Math.max(6, Math.min(100, point.totalTokens / peakTokens * 100))}%` }} />)}
            </div>
          </section>

          <section className="mt-6" aria-labelledby="per-key-breakdown-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="per-key-breakdown-title" className="text-sm font-semibold text-[var(--text)]">{dimension === "provider" ? "Provider" : "Model"} breakdown</h3>
              <div role="radiogroup" aria-label="Breakdown mode" className="inline-flex overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]">
                {["provider", "model"].map((value) => <button key={value} type="button" role="radio" aria-checked={dimension === value} onClick={() => setDimension(value)} className={`min-h-[var(--touch-min)] px-3 text-sm font-medium ${dimension === value ? "bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}>{value[0].toUpperCase() + value.slice(1)}</button>)}
              </div>
            </div>
            <div className="usage-table-scroll mt-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)]" tabIndex={0} role="region" aria-label={`Per-key ${dimension} breakdown table`}>
              <table className="usage-data-table w-full min-w-[320px]">
                <thead>
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start">{dimension === "provider" ? "Provider" : "Model"}</th>
                    <th scope="col" className="px-3 py-2 text-end">Requests</th>
                    <th scope="col" className="px-3 py-2 text-end">Total tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.length ? groups.map((group) => <tr key={group.key} className="border-t border-[var(--border-subtle)]">
                    <td className="px-3 py-2 font-mono text-[var(--text)]" title={group.key}>{group.key}</td>
                    <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">{fmt(group.requests)}</td>
                    <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{fmt(group.totalTokens)}</td>
                  </tr>) : <tr><td colSpan={3} className="px-3 py-6 text-center text-[var(--text-muted)]">N/A</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-6 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)]">
            <button type="button" className="flex min-h-[var(--touch-min)] w-full items-center justify-between gap-3 bg-[var(--surface-muted)] px-3 text-start text-sm font-semibold text-[var(--text)]" aria-expanded={requestsOpen} onClick={() => setRequestsOpen(!requestsOpen)}>
              <span>Request series</span>
              <span className="text-[var(--text-muted)]">{requestsOpen ? "Hide" : "Show"}</span>
            </button>
            {requestsOpen && <div className="usage-table-scroll" tabIndex={0} role="region" aria-label="Request series table">
              <table className="usage-data-table w-full min-w-[420px]">
                <thead>
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start">Model</th>
                    <th scope="col" className="px-3 py-2 text-start">Provider</th>
                    <th scope="col" className="px-3 py-2 text-end">Requests</th>
                    <th scope="col" className="px-3 py-2 text-end">Last used</th>
                  </tr>
                </thead>
                <tbody>
                  {row.series.map((point, index) => <tr key={`${point.model}-${index}`} className="border-t border-[var(--border-subtle)]">
                    <td className="px-3 py-2 font-mono text-[var(--text)]" title={point.model}>{point.model}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">{point.provider || "N/A"}</td>
                    <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">{fmt(point.requests)}</td>
                    <td className="px-3 py-2 text-end text-[var(--text-muted)]">{fmtTime(point.lastUsed)}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          </section>
        </div>
      </>}
    </div>
  </section>;
}
