"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useState, useEffect, useCallback } from "react";
import { Activity, ArrowUpRight, CheckCircle2, CircleDashed, Clock3, Gauge, ImageIcon, RefreshCw } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Button } from "@/shared/components";
import LoadFailedState from "@/shared/components/LoadFailedState";

const num = (value) => (typeof value === "number" && Number.isFinite(value) ? value.toLocaleString() : "N/A");
const fmtTokens = (n) => {
  if (typeof n !== "number" || !Number.isFinite(n)) return "N/A";
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
};
const fmtUptime = (ms) => {
  if (!ms || ms <= 0) return "N/A";
  const m = Math.floor(ms / 60000);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};
const WINDOW_TABS = [
  { id: "today", label: "Today" }, { id: "yesterday", label: "Yesterday" },
  { id: "last7d", label: "7 days" }, { id: "last30d", label: "30 days" }, { id: "all", label: "All time" },
];
const REASON_LABELS = {
  applied: "Prompt exceeded threshold", below_threshold: "Below size threshold", not_profitable: "Compression not profitable",
  below_min_chars: "Below minimum chars", below_min_tokens: "Below minimum tokens", unsupported_model: "Model not in allowlist",
  unsupported_format: "Not a Claude request", timeout: "Compression timed out", transform_error: "Transform error",
  passthrough: "Passthrough", disabled: "Disabled", not_installed: "Not installed",
};
const HISTORY_COLUMNS = ["Time", "Model", "Original", "Compressed", "Saved", "%", "Duration", "Status"];

function Panel({ id, title, summary, action, children }) {
  return (
    <section
      id={id}
      className="surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
    >
      <header className="flex min-h-14 flex-col gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[var(--text)]">{title}</h2>
          {summary ? <p className="text-xs text-[var(--text-muted)]">{summary}</p> : null}
        </div>
        {action ? <div className="min-w-0 max-w-full shrink-0">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

function MetricCell({ label, value, sub, icon: Icon, tone }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-4">
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
        {Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0" /> : null}
        <span className="break-words">{label}</span>
      </span>
      <strong className={`break-words font-mono text-xl font-semibold tabular-nums ${tone || "text-[var(--text)]"}`}>{value}</strong>
      {sub ? <span className="break-words text-xs text-[var(--text-muted)]">{sub}</span> : null}
    </div>
  );
}

function StatusSkeleton() {
  return (
    <section
      role="status"
      aria-busy="true"
      className="surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-panel)] sm:p-5"
    >
      <span className="sr-only">Loading PXPIPE status</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="h-5 w-40 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
          <div className="h-6 w-24 rounded-[var(--radius-pill)] bg-[var(--surface-muted)]" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((cell) => (
            <div key={cell} className="flex flex-col gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)] p-4">
              <div className="h-3 w-20 rounded-[var(--radius-compact)] bg-[var(--border-subtle)]" />
              <div className="h-6 w-24 rounded-[var(--radius-compact)] bg-[var(--border)]" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function PxpipeClient() {
  const [status, setStatus] = useState(null);
  const [health, setHealth] = useState(null);
  const [stats, setStats] = useState(null);
  const [logs, setLogs] = useState(null);
  const [windowId, setWindowId] = useState("last7d");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // A failed status load is a load failure, never "Not installed": the status
  // response is required; stats, logs and health stay fail-open placeholders.
  const refresh = useCallback(async () => {
    setLoading(true);
    const readJson = async (res) => (res.ok ? res.json() : null);
    try {
      const [statusRes, statsRes, logsRes] = await Promise.all([
        fetch("/api/pxpipe/status", { headers: { "Cache-Control": "no-store" } }),
        fetch("/api/pxpipe/stats").catch(() => null),
        fetch("/api/pxpipe/logs?limit=50").catch(() => null),
      ]);
      if (!statusRes.ok) throw new Error(`status ${statusRes.status}`);
      setStatus(await statusRes.json());
      setLoadFailed(false);
      setStats(statsRes ? await readJson(statsRes).catch(() => null) : null);
      setLogs(logsRes ? await readJson(logsRes).catch(() => null) : null);
      const healthRes = await fetch("/api/pxpipe/health", { method: "POST" }).catch(() => null);
      setHealth(healthRes ? await readJson(healthRes).catch(() => null) : null);
    } catch {
      setStatus(null);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const unavailable = loadFailed || (!loading && !status);
  const initialLoading = loading && !status && !loadFailed;
  const w = stats?.windows?.[windowId];
  const installed = Boolean(status?.installed);
  const statusLabel = !status ? "N/A" : !status.installed ? "Not installed" : health?.healthy ? "Healthy" : status.running ? "Running" : "Stopped";
  const statusTone = !status || !status.installed
    ? "text-[var(--text-muted)]"
    : health?.healthy
      ? "text-[var(--success)]"
      : "text-[var(--warning)]";
  const timeline = Array.isArray(stats?.timeline) ? stats.timeline : null;
  const hasTimelineSavings = Boolean(timeline?.some((day) => day && day.tokensSavedEst > 0));
  const recent = Array.isArray(stats?.recent) ? stats.recent.slice(0, 50) : [];

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href="/dashboard/token-saver"
        className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]"
      >
        Token Saver settings
        <ArrowUpRight size={16} aria-hidden="true" />
      </a>
      <Button type="button" size="sm" variant="secondary" onClick={refresh} disabled={loading} aria-busy={loading}>
        <RefreshCw size={16} aria-hidden="true" className={loading ? "animate-spin" : ""} />
        {loading ? "Refreshing..." : "Refresh"}
      </Button>
    </div>
  );

  const windowTabs = (
    <div
      role="group"
      aria-label="Savings window"
      className="flex max-w-full flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-1"
    >
      {WINDOW_TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setWindowId(tab.id)}
          aria-pressed={windowId === tab.id}
          className={`pxpipe-seg inline-flex min-h-11 items-center justify-center rounded-[var(--radius-compact)] border px-3 text-xs font-medium transition-colors ${windowId === tab.id ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  const savingsCells = [
    { label: "Original tokens", value: w && w.tokensBeforeEst != null ? fmtTokens(w.tokensBeforeEst) : "N/A" },
    { label: "After PXPIPE", value: w && w.tokensAfterEst != null ? fmtTokens(w.tokensAfterEst) : "N/A" },
    { label: "Saved", value: w && w.tokensSavedEst != null ? fmtTokens(w.tokensSavedEst) : "N/A", good: true },
    { label: "Reduction", value: w && w.savedPct != null ? `${w.savedPct}%` : "N/A", good: true },
  ];

  return (
    <div className="pxpipe-page flex min-w-0 max-w-full flex-col gap-5">
      <header className="pxpipe-hero flex min-w-0 flex-col gap-3 border-b border-[var(--border)] pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Observe</p>
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">PXPIPE</h1>
          <p className="mt-1 max-w-[64ch] text-sm text-[var(--text-muted)]">Compression module state, measured token savings, and recent decisions.</p>
        </div>
        {headerActions}
      </header>

      {unavailable ? (
        <LoadFailedState
          title="PXPIPE status unavailable"
          message="The module status could not be loaded, so install and health state are unknown. Retry to load it again."
          onRetry={refresh}
          retrying={loading}
        />
      ) : initialLoading ? (
        <StatusSkeleton />
      ) : status ? (
        <>
          <section
            aria-labelledby="pxpipe-status-title"
            className="surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
          >
            <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Pipeline</p>
                <h2 id="pxpipe-status-title" className="m-0 text-lg font-semibold text-[var(--text)]">Pipeline status</h2>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium ${statusTone}`}>
                <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                {statusLabel}
              </span>
            </header>
            <div className="grid gap-px bg-[var(--border-subtle)] sm:grid-cols-2 xl:grid-cols-3">
              <MetricCell
                label="State"
                value={statusLabel}
                icon={health?.healthy ? CheckCircle2 : CircleDashed}
                tone={statusTone}
                sub={status.enabled ? "Enabled in pipeline" : "Disabled in pipeline"}
              />
              <MetricCell
                label="Version"
                value={status.version ? `v${status.version}` : "N/A"}
                icon={ImageIcon}
                sub="pxpipe-proxy"
              />
              <MetricCell
                label="Uptime"
                value={fmtUptime(status.uptimeMs)}
                icon={Clock3}
                sub="module loaded"
              />
            </div>
            <dl className="pxpipe-pipeline-counts m-0 grid grid-cols-3 gap-px border-t border-[var(--border-subtle)] bg-[var(--border-subtle)]">
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Requests</dt>
                <dd className="m-0 font-mono text-base font-semibold tabular-nums text-[var(--text)]">{num(w?.requests)}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Compressed</dt>
                <dd className="m-0 font-mono text-base font-semibold tabular-nums text-[var(--success)]">{num(w?.compressed)}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Bypassed</dt>
                <dd className="m-0 font-mono text-base font-semibold tabular-nums text-[var(--text)]">{num(w?.bypassed)}</dd>
              </div>
            </dl>
          </section>

          {!installed ? (
            <section className="surface-panel flex min-w-0 items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-panel)]">
              <CircleDashed size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
              <div className="min-w-0">
                <h2 className="m-0 text-sm font-semibold text-[var(--text)]">PXPIPE is not installed</h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">Install and enable the compression module in Token Saver settings to collect savings data.</p>
              </div>
            </section>
          ) : null}

          <Panel
            title="Token savings"
            summary="Estimated reduction in body size; billed Usage remains authoritative"
            action={windowTabs}
          >
            <div className="grid gap-px bg-[var(--border-subtle)] sm:grid-cols-2 lg:grid-cols-4">
              {savingsCells.map((cell) => (
                <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-4">
                  <p className="m-0 text-xs text-[var(--text-muted)]">{cell.label}</p>
                  <p className={`m-0 break-words font-mono text-xl font-semibold tabular-nums ${cell.good ? "text-[var(--success)]" : "text-[var(--text)]"}`}>{cell.value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
              <span>Images generated: <span className="font-mono tabular-nums text-[var(--text)]">{num(w?.imagesGenerated)}</span></span>
              <span>Average compression: <span className="font-mono tabular-nums text-[var(--text)]">{w && w.avgCompressionMs != null ? `${w.avgCompressionMs}ms` : "N/A"}</span></span>
              <span>Errors: <span className="font-mono tabular-nums text-[var(--text)]">{num(w?.errors)}</span></span>
            </div>
          </Panel>

          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Panel title="Savings timeline" summary="Tokens saved over the last 30 days">
              <div className="p-4 sm:p-5">
                {stats === null ? (
                  <p className="flex min-h-32 items-center justify-center gap-2 text-center text-sm text-[var(--text-muted)]">
                    <CircleDashed size={18} aria-hidden="true" /> Savings statistics are unavailable.
                  </p>
                ) : hasTimelineSavings ? (
                  <div role="img" aria-label="Tokens saved over the last 30 days">
                    <ResponsiveContainer width="100%" height={220}>
                      <AreaChart data={timeline} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                          tickFormatter={(d) => (typeof d === "string" ? d.slice(5) : "")}
                          tickLine={false}
                          axisLine={{ stroke: "var(--border)" }}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                          tickFormatter={fmtTokens}
                          width={48}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          formatter={(value) => [fmtTokens(value), "Tokens saved"]}
                          contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-control)", color: "var(--text)" }}
                          labelStyle={{ color: "var(--text-muted)" }}
                          itemStyle={{ color: "var(--text)" }}
                          cursor={{ stroke: "var(--border-strong)" }}
                        />
                        <Area type="monotone" dataKey="tokensSavedEst" stroke="var(--chart-1)" fill="var(--accent-wash)" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex min-h-32 items-center justify-center gap-2 text-center text-sm text-[var(--text-muted)]">
                    <CircleDashed size={18} aria-hidden="true" /> No savings recorded yet. Enable PXPIPE and route a large Claude request.
                  </div>
                )}
              </div>
            </Panel>

            <Panel id="logs" title="Install log" summary="PXPIPE setup output">
              <div className="p-4 sm:p-5">
                {logs === null ? (
                  <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                    <CircleDashed size={17} aria-hidden="true" /> Install log is unavailable.
                  </p>
                ) : logs.installLog ? (
                  <pre
                    tabIndex={0}
                    role="group"
                    aria-label="PXPIPE install log"
                    className="code-surface pxpipe-log mt-0 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border border-[var(--border)] p-3 font-mono text-[13px] leading-[18px] tabular-nums"
                  >
                    {logs.installLog}
                  </pre>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                    <CircleDashed size={17} aria-hidden="true" /> No install log yet.
                  </p>
                )}
              </div>
            </Panel>
          </div>

          <Panel title="History" summary="Latest 50 compression decisions">
            <div tabIndex={0} role="region" aria-label="Compression history table" className="max-w-full overflow-x-auto">
              <table className="pxpipe-table">
                <thead>
                  <tr>
                    {HISTORY_COLUMNS.map((heading, index) => (
                      <th key={heading} scope="col" className={index > 1 && index < 7 ? "pxpipe-num" : "pxpipe-start"}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recent.map((ev, index) => {
                    const applied = Boolean(ev.applied);
                    const failed = ev.reason === "transform_error" || ev.reason === "timeout";
                    const pillTone = applied
                      ? "border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]"
                      : failed
                        ? "border-[var(--danger)] bg-[var(--danger-pill-bg)] text-[var(--danger)]"
                        : "border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]";
                    const pillClass = `pxpipe-pill inline-flex min-h-6 max-w-full items-center gap-2 whitespace-normal break-words rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-xs font-medium ${pillTone}`;
                    const pillLabel = applied ? "Compressed" : REASON_LABELS[ev.reason] || ev.reason || "N/A";
                    const recorded = ev.ts ? new Date(ev.ts).toLocaleString() : null;
                    return (
                      <tr key={`${ev.ts}-${index}`}>
                        <td className="pxpipe-start pxpipe-muted">{recorded || "Not recorded"}</td>
                        <td className="pxpipe-start font-mono">{ev.provider ? `${ev.provider}/${ev.model}` : ev.model || "N/A"}</td>
                        <td className="pxpipe-num">{applied && ev.tokensBeforeEst != null ? fmtTokens(ev.tokensBeforeEst) : "N/A"}</td>
                        <td className="pxpipe-num">{applied && ev.tokensAfterEst != null ? fmtTokens(ev.tokensAfterEst) : "N/A"}</td>
                        <td className="pxpipe-num text-[var(--success)]">{applied && ev.tokensSavedEst != null ? fmtTokens(ev.tokensSavedEst) : "N/A"}</td>
                        <td className="pxpipe-num">{applied && ev.savedPct != null ? `${ev.savedPct}%` : "N/A"}</td>
                        <td className="pxpipe-num">{ev.durationMs != null ? `${ev.durationMs}ms` : "N/A"}</td>
                        <td className="pxpipe-start">
                          <span className={pillClass} title={ev.detail || ""}>
                            <span aria-hidden="true" className={applied ? "pxpipe-pill__dot size-2 shrink-0 rounded-[var(--radius-pill)] bg-current" : "pxpipe-pill__diamond size-2 shrink-0 rotate-45 bg-current"} />
                            {pillLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {recent.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="pxpipe-empty">
                        {stats === null ? "Compression history is unavailable." : "No PXPIPE activity yet"}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}
