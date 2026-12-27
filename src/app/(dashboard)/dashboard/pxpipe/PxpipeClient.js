"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import Icon from "@/shared/components/Icon";
import Button from "@/shared/components/Button";
import PageHeader from "@/shared/components/PageHeader";
import { Panel, PanelHeader, PanelBody } from "@/shared/components/Card";
import LoadFailedState from "@/shared/components/LoadFailedState";
import SegmentedControl from "@/shared/components/SegmentedControl";
import { Skeleton } from "@/shared/components/Loading";
import { cn } from "@/shared/utils/cn";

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
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7d", label: "7 days" },
  { value: "last30d", label: "30 days" },
  { value: "all", label: "All time" },
];

const REASON_LABELS = {
  applied: "Prompt exceeded threshold",
  below_threshold: "Below size threshold",
  not_profitable: "Compression not profitable",
  below_min_chars: "Below minimum chars",
  below_min_tokens: "Below minimum tokens",
  unsupported_model: "Model not in allowlist",
  unsupported_format: "Not a Claude request",
  timeout: "Compression timed out",
  transform_error: "Transform error",
  passthrough: "Passthrough",
  disabled: "Disabled",
  not_installed: "Not installed",
};

const HISTORY_COLUMNS = ["Time", "Model", "Original", "Compressed", "Saved", "Pct", "Duration", "Status"];

function MetricCell({ label, value, sub, icon, tone }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-4">
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
        {icon ? <Icon name={icon} size={16} /> : null}
        <span className="break-words">{label}</span>
      </span>
      <strong className={cn("data-text break-words text-xl font-semibold", tone || "text-[var(--text)]")}>{value}</strong>
      {sub ? <span className="break-words text-xs text-[var(--text-muted)]">{sub}</span> : null}
    </div>
  );
}

function StatusSkeleton() {
  return (
    <Panel>
      <PanelBody>
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Loading PXPIPE status</span>
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-6 w-24 rounded-[var(--radius-pill)]" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((cell) => (
              <div key={cell} className="flex flex-col gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)] p-4">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-6 w-24" />
              </div>
            ))}
          </div>
        </div>
      </PanelBody>
    </Panel>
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

  // A failed status load is a load failure, never "Not installed": the
  // status response is required; stats, logs, and health stay fail-open
  // placeholders. DESIGN.md 9.2 "PXPIPE".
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

  useEffect(() => {
    // Data-fetch-on-mount: refresh() is an async function whose eventual
    // setState calls happen after awaits, not synchronously in this effect
    // body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const unavailable = loadFailed || (!loading && !status);
  const initialLoading = loading && !status && !loadFailed;
  const w = stats?.windows?.[windowId];
  const installed = Boolean(status?.installed);
  const statusLabel = !status ? "N/A" : !status.installed ? "Not installed" : health?.healthy ? "Healthy" : status.running ? "Running" : "Stopped";
  const statusTone = !status || !status.installed ? "text-[var(--text-muted)]" : health?.healthy ? "text-[var(--success)]" : "text-[var(--warning)]";
  const timeline = Array.isArray(stats?.timeline) ? stats.timeline : null;
  const hasTimelineSavings = Boolean(timeline?.some((day) => day && day.tokensSavedEst > 0));
  const recent = Array.isArray(stats?.recent) ? stats.recent.slice(0, 50) : [];

  const savingsCells = [
    { label: "Original tokens", value: w && w.tokensBeforeEst != null ? fmtTokens(w.tokensBeforeEst) : "N/A" },
    { label: "After PXPIPE", value: w && w.tokensAfterEst != null ? fmtTokens(w.tokensAfterEst) : "N/A" },
    { label: "Saved", value: w && w.tokensSavedEst != null ? fmtTokens(w.tokensSavedEst) : "N/A", good: true },
    { label: "Reduction", value: w && w.savedPct != null ? `${w.savedPct}%` : "N/A", good: true },
  ];

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-5">
      <PageHeader
        eyebrow="Observe"
        title="PXPIPE"
        description="Compression module state, measured token savings, and recent decisions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard/token-saver"
              className="hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Token Saver settings
              <Icon name="arrow_outward" size={16} />
            </Link>
            <Button size="sm" variant="secondary" icon="refresh" onClick={refresh} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
          </div>
        }
      />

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
          <Panel>
            <PanelHeader
              title="Pipeline status"
              actions={
                <span className={cn("inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium", statusTone)}>
                  <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                  {statusLabel}
                </span>
              }
            />
            <div className="grid gap-px bg-[var(--border-subtle)] sm:grid-cols-2 xl:grid-cols-3">
              <MetricCell label="State" value={statusLabel} icon={health?.healthy ? "check_circle" : "radio_button_unchecked"} tone={statusTone} sub={status.enabled ? "Enabled in pipeline" : "Disabled in pipeline"} />
              <MetricCell label="Version" value={status.version ? `v${status.version}` : "N/A"} icon="image" sub="pxpipe-proxy" />
              <MetricCell label="Uptime" value={fmtUptime(status.uptimeMs)} icon="schedule" sub="module loaded" />
            </div>
            <dl className="m-0 grid grid-cols-3 gap-px border-t border-[var(--border-subtle)] bg-[var(--border-subtle)]">
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Requests</dt>
                <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{num(w?.requests)}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Compressed</dt>
                <dd className="data-text m-0 text-base font-semibold text-[var(--success)]">{num(w?.compressed)}</dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro text-[var(--text-muted)]">Bypassed</dt>
                <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{num(w?.bypassed)}</dd>
              </div>
            </dl>
          </Panel>

          {!installed ? (
            <Panel>
              <PanelBody className="flex items-start gap-3">
                <Icon name="radio_button_unchecked" size={18} className="mt-0.5 shrink-0 text-[var(--text-muted)]" />
                <div className="min-w-0">
                  <h2 className="m-0 text-sm font-semibold text-[var(--text)]">PXPIPE is not installed</h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">Install and enable the compression module in Token Saver settings to collect savings data.</p>
                </div>
              </PanelBody>
            </Panel>
          ) : null}

          <Panel>
            <PanelHeader
              title="Token savings"
              actions={<SegmentedControl aria-label="Savings window" options={WINDOW_TABS} value={windowId} onChange={setWindowId} />}
            />
            <div className="grid gap-px bg-[var(--border-subtle)] sm:grid-cols-2 lg:grid-cols-4">
              {savingsCells.map((cell) => (
                <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-4">
                  <p className="m-0 text-xs text-[var(--text-muted)]">{cell.label}</p>
                  <p className={cn("data-text m-0 break-words text-xl font-semibold", cell.good ? "text-[var(--success)]" : "text-[var(--text)]")}>{cell.value}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
              <span>Images generated: <span className="data-text text-[var(--text)]">{num(w?.imagesGenerated)}</span></span>
              <span>Average compression: <span className="data-text text-[var(--text)]">{w && w.avgCompressionMs != null ? `${w.avgCompressionMs}ms` : "N/A"}</span></span>
              <span>Errors: <span className="data-text text-[var(--text)]">{num(w?.errors)}</span></span>
            </div>
          </Panel>

          <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Panel>
              <PanelHeader title="Savings timeline" />
              <PanelBody>
                {stats === null ? (
                  <p className="flex min-h-32 items-center justify-center gap-2 text-center text-sm text-[var(--text-muted)]">
                    <Icon name="radio_button_unchecked" size={18} /> Savings statistics are unavailable.
                  </p>
                ) : hasTimelineSavings ? (
                  <div role="img" aria-label="Tokens saved over the last 30 days">
                    <ResponsiveContainer width="100%" height={220}>
                      <AreaChart data={timeline} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--text-muted)" }} tickFormatter={(d) => (typeof d === "string" ? d.slice(5) : "")} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
                        <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} tickFormatter={fmtTokens} width={48} tickLine={false} axisLine={false} />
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
                    <Icon name="radio_button_unchecked" size={18} /> No savings recorded yet. Enable PXPIPE and route a large Claude request.
                  </div>
                )}
              </PanelBody>
            </Panel>

            <Panel>
              <PanelHeader title="Install log" />
              <PanelBody>
                {logs === null ? (
                  <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                    <Icon name="radio_button_unchecked" size={17} /> Install log is unavailable.
                  </p>
                ) : logs.installLog ? (
                  <pre tabIndex={0} role="group" aria-label="PXPIPE install log" className="code-surface data-text m-0 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border border-[var(--border)] p-3 text-[13px] leading-[18px]">
                    {logs.installLog}
                  </pre>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                    <Icon name="radio_button_unchecked" size={17} /> No install log yet.
                  </p>
                )}
              </PanelBody>
            </Panel>
          </div>

          <Panel>
            <PanelHeader title="History" />
            <div tabIndex={0} role="region" aria-label="Compression history table" className="max-w-full overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead className="bg-[var(--surface-muted)]">
                  <tr>
                    {HISTORY_COLUMNS.map((heading, index) => (
                      <th key={heading} scope="col" className={cn("data-text whitespace-nowrap px-4 py-2 text-xs font-semibold text-[var(--text-muted)]", index > 1 && index < 7 ? "text-end" : "text-start")}>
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
                    const pillLabel = applied ? "Compressed" : REASON_LABELS[ev.reason] || ev.reason || "N/A";
                    const recorded = ev.ts ? new Date(ev.ts).toLocaleString() : null;
                    return (
                      <tr key={`${ev.ts}-${index}`} className="border-t border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]">
                        <td className="data-text whitespace-nowrap px-4 py-2 text-xs text-[var(--text-muted)]">{recorded || "Not recorded"}</td>
                        <td className="data-text whitespace-nowrap px-4 py-2 text-xs text-[var(--text)]">{ev.provider ? `${ev.provider}/${ev.model}` : ev.model || "N/A"}</td>
                        <td className="data-text px-4 py-2 text-end text-xs text-[var(--text)]">{applied && ev.tokensBeforeEst != null ? fmtTokens(ev.tokensBeforeEst) : "N/A"}</td>
                        <td className="data-text px-4 py-2 text-end text-xs text-[var(--text)]">{applied && ev.tokensAfterEst != null ? fmtTokens(ev.tokensAfterEst) : "N/A"}</td>
                        <td className="data-text px-4 py-2 text-end text-xs text-[var(--success)]">{applied && ev.tokensSavedEst != null ? fmtTokens(ev.tokensSavedEst) : "N/A"}</td>
                        <td className="data-text px-4 py-2 text-end text-xs text-[var(--text)]">{applied && ev.savedPct != null ? `${ev.savedPct}%` : "N/A"}</td>
                        <td className="data-text px-4 py-2 text-end text-xs text-[var(--text)]">{ev.durationMs != null ? `${ev.durationMs}ms` : "N/A"}</td>
                        <td className="px-4 py-2">
                          <span className={cn("data-text inline-flex min-h-6 max-w-full items-center gap-2 whitespace-normal break-words rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-xs font-medium", pillTone)} title={ev.detail || ""}>
                            <span aria-hidden="true" className={cn("size-2 shrink-0 bg-current", applied ? "rounded-full" : "rotate-45")} />
                            {pillLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {recent.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                        {stats === null ? "Compression history is unavailable." : "No PXPIPE activity yet."}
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
