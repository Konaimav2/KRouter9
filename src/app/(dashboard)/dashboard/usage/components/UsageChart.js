"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  Panel,
  PanelHeader,
  Badge,
  Button,
  Icon,
  LoadFailedState,
  Loading,
} from "@/shared/components";
import { formatNumber, formatCost, formatCompact, formatAgo } from "./format";

const STALE_MS = 30000;
const BACKGROUND_REFRESH_INTERVAL_MS = 5000;

function SeriesDot({ cx, cy, shape, color }) {
  if (cx == null || cy == null) return null;
  if (shape === "square") {
    return (
      <rect
        x={cx - 3.5}
        y={cy - 3.5}
        width={7}
        height={7}
        fill={color}
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    );
  }
  return <circle cx={cx} cy={cy} r={3.2} fill={color} stroke="var(--surface)" strokeWidth={1.5} />;
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-raised)] p-2 text-xs shadow-[var(--shadow-menu)]">
      <p className="m-0 mb-1 font-medium text-[var(--text)]">{label}</p>
      {payload.map((entry) => {
        const isCost = entry.dataKey === "cost";
        return (
          <p key={entry.dataKey} className="m-0 flex items-center gap-2 text-[var(--text-muted)]">
            <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ backgroundColor: entry.color }} />
            <span>{isCost ? "Cost" : "Tokens"}</span>
            <span className="data-text ms-auto text-[var(--text)]">
              {isCost ? formatCost(entry.value) : formatNumber(entry.value)}
            </span>
          </p>
        );
      })}
    </div>
  );
}

function freshnessOf({ streamState, lastUpdate, now, chartError, dataLoaded, loading }) {
  if (loading && !dataLoaded) {
    return { tone: "neutral", label: "Loading", detail: "Loading chart data" };
  }
  if (chartError && !dataLoaded) {
    return { tone: "danger", label: "Load failed", detail: "Chart data did not load" };
  }
  if (chartError && dataLoaded) {
    return { tone: "warning", label: "Update failed", detail: "Showing the last loaded chart" };
  }
  const age = lastUpdate ? Math.max(0, now - lastUpdate) : null;
  if (streamState === "disconnected") {
    return {
      tone: "danger",
      label: "Disconnected",
      detail: age != null ? `Last update ${formatAgo(age)}` : "No live updates received",
    };
  }
  if (streamState === "reconnecting") {
    return { tone: "warning", label: "Reconnecting", detail: "Live stream dropped, retrying" };
  }
  if (streamState === "connected" && age != null && age <= STALE_MS) {
    return { tone: "success", label: "Live", detail: `Updated ${formatAgo(age)}` };
  }
  if (streamState === "connected") {
    return {
      tone: "warning",
      label: "Stale",
      detail: age != null ? `Last update ${formatAgo(age)}` : "No live update yet",
    };
  }
  return { tone: "neutral", label: "Connecting", detail: "Waiting for live updates" };
}

export default function UsageChart({ query, validRange, streamState, lastUpdate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fetchedAt, setFetchedAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const abortRef = useRef(null);
  const lastFetchAtRef = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadChart = useCallback(
    async ({ background = false } = {}) => {
      if (!validRange || !query) {
        setLoading(false);
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      if (!background) {
        setLoading(true);
        setData(null);
        setError("");
      }
      try {
        const res = await fetch(`/api/usage/chart?${query}`, { signal: controller.signal, cache: "no-store" });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
        if (!Array.isArray(body)) throw new Error("Unexpected chart response");
        setData(body);
        setError("");
        setFetchedAt(Date.now());
        lastFetchAtRef.current = Date.now();
      } catch (err) {
        if (err?.name === "AbortError") return;
        setError(err?.message || "network error");
      } finally {
        if (abortRef.current === controller) setLoading(false);
      }
    },
    [query, validRange]
  );

  useEffect(() => {
    // Chart data reloads whenever the selected range changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadChart();
    return () => abortRef.current?.abort();
  }, [loadChart]);

  useEffect(() => {
    if (!lastUpdate) return undefined;
    const timer = setTimeout(() => {
      if (Date.now() - lastFetchAtRef.current >= BACKGROUND_REFRESH_INTERVAL_MS) {
        loadChart({ background: true });
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [lastUpdate, loadChart]);

  const dataLoaded = Boolean(data);
  const hasData = Array.isArray(data) && data.some((point) => (Number(point?.tokens) || 0) > 0 || (Number(point?.cost) || 0) > 0);
  const freshness = freshnessOf({ streamState, lastUpdate, now, chartError: error, dataLoaded, loading });

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title="Usage trend"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={freshness.tone} dot>
              {freshness.label}
            </Badge>
            <span className="max-w-[9rem] truncate text-xs text-[var(--text-muted)]" aria-live="polite" title={freshness.detail}>
              {freshness.detail}
            </span>
          </div>
        }
      />
      <div className="flex flex-col gap-3 p-4 sm:p-5">
        {!validRange ? (
          <p className="m-0 text-sm text-[var(--text-muted)]">Choose a valid date range to load the chart.</p>
        ) : null}

        {validRange && loading && !data ? <Loading label="Loading usage chart" rows={4} /> : null}

        {validRange && !loading && error && !data ? (
          <LoadFailedState
            title="Usage chart could not be loaded"
            message={`${error}. Retry to load the chart for this range.`}
            onRetry={() => loadChart()}
            retrying={loading}
          />
        ) : null}

        {validRange && data && !hasData ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="query_stats" size={22} />
            </span>
            <p className="m-0 text-sm font-semibold text-[var(--text)]">No usage recorded for this range.</p>
            <p className="m-0 max-w-prose text-sm text-[var(--text-muted)]">
              Requests recorded on the gateway appear here once they fall inside the selected dates.
            </p>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => loadChart()}>
              Refresh chart
            </Button>
          </div>
        ) : null}

        {validRange && data && hasData ? (
          <>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-2">
                <svg width="28" height="12" aria-hidden="true">
                  <line x1="0" y1="6" x2="28" y2="6" stroke="var(--chart-1)" strokeWidth="2" />
                  <circle cx="14" cy="6" r="3.2" fill="var(--chart-1)" />
                </svg>
                Tokens
              </span>
              <span className="inline-flex items-center gap-2">
                <svg width="28" height="12" aria-hidden="true">
                  <line x1="0" y1="6" x2="28" y2="6" stroke="var(--chart-2)" strokeWidth="2" strokeDasharray="6 4" />
                  <rect x="10.5" y="2.5" width="7" height="7" fill="var(--chart-2)" />
                </svg>
                Cost (USD)
              </span>
              {fetchedAt ? (
                <span className="ms-auto">
                  Chart loaded {formatAgo(now ? Math.max(0, now - fetchedAt) : 0)}
                </span>
              ) : null}
            </div>
            <div
              role="img"
              aria-label={`Usage trend, ${data.length} data point${data.length === 1 ? "" : "s"} from ${data[0]?.label || "start"} to ${data[data.length - 1]?.label || "end"}`}
              className="min-w-0 w-full"
            >
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)" }}
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    minTickGap={24}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    yAxisId="left"
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    tickFormatter={formatCompact}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    tickFormatter={(value) => `$${Number(value).toFixed(2)}`}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="tokens"
                    name="Tokens"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    dot={<SeriesDot shape="circle" color="var(--chart-1)" />}
                    activeDot={<SeriesDot shape="circle" color="var(--chart-1)" />}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cost"
                    name="Cost"
                    stroke="var(--chart-2)"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    dot={<SeriesDot shape="square" color="var(--chart-2)" />}
                    activeDot={<SeriesDot shape="square" color="var(--chart-2)" />}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {error ? (
              <p role="status" className="m-0 text-xs text-[var(--warning)]">
                Last refresh failed ({error}); showing the previously loaded chart.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </Panel>
  );
}

UsageChart.propTypes = {
  query: PropTypes.string,
  validRange: PropTypes.bool,
  streamState: PropTypes.string,
  lastUpdate: PropTypes.number,
};
