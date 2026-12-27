"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import { fmtCompactTokens } from "./tokenDisplay";

const fmtCost = (n) => `$${(n || 0).toFixed(4)}`;

function formatClock(date) {
  if (!date) return "";
  return new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function SeriesMarker({ cx, cy, shape, color }) {
  if (cx === null || cx === undefined || cy === null || cy === undefined) return null;
  if (shape === "square") {
    return <rect x={cx - 3} y={cy - 3} width={6} height={6} fill={color} stroke="var(--surface)" strokeWidth={1} />;
  }
  return <circle cx={cx} cy={cy} r={3} fill={color} stroke="var(--surface)" strokeWidth={1} />;
}

SeriesMarker.propTypes = {
  cx: PropTypes.number,
  cy: PropTypes.number,
  shape: PropTypes.string,
  color: PropTypes.string,
};

function TrendTooltip({ active, payload, label, chartMode }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload || {};
  const value = chartMode === "tokens" ? point.tokens : point.cost;
  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 py-2 text-xs text-[var(--text)] shadow-[var(--shadow-menu)]">
      <p className="m-0 text-[var(--text-muted)]">{label}</p>
      <p className="m-0 mt-1 font-mono tabular-nums text-[var(--text)]">
        {chartMode === "tokens" ? fmtCompactTokens(value) : fmtCost(value)}
        <span className="ms-2 text-[var(--text-muted)]">{chartMode === "tokens" ? "Tokens" : "Cost"}</span>
      </p>
    </div>
  );
}

TrendTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.array,
  label: PropTypes.string,
  chartMode: PropTypes.string,
};

export default function UsageChart({ period = "7d", viewMode = "tokens", scopeQuery }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const requestId = useRef(0);
  const query = scopeQuery || new URLSearchParams({ period }).toString();
  const chartMode = viewMode === "costs" ? "cost" : "tokens";

  const fetchData = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/usage/chart?${query}`);
      if (!res.ok) throw new Error("Usage trend could not be refreshed.");
      const json = await res.json();
      if (request !== requestId.current) return;
      setData(json);
      setLoaded(true);
      setLastUpdated(new Date());
    } catch {
      if (request === requestId.current) setError("Usage trend could not be refreshed. Existing data is still shown.");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    // Loading follows the URL-derived scope; older responses cannot replace it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData();
    return () => { requestId.current += 1; };
  }, [fetchData]);

  // Gate on the metric actually being displayed. Testing tokens OR cost would let a
  // zero-cost period render an all-zero cost chart just because tokens moved.
  const hasData = chartMode === "cost"
    ? data.some((d) => Number(d.cost) > 0)
    : data.some((d) => Number(d.tokens) > 0);

  const primaryColor = chartMode === "cost" ? "var(--chart-series-secondary)" : "var(--chart-series-primary)";
  const markerShape = chartMode === "cost" ? "square" : "circle";

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-3 overflow-hidden p-3 sm:p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-2 text-[var(--text)]">
          <span
            aria-hidden="true"
            className={chartMode === "cost"
              ? "inline-block size-2.5 bg-[var(--chart-series-secondary)]"
              : "inline-block size-2.5 rounded-[var(--radius-pill)] bg-[var(--chart-series-primary)]"}
          />
          <span className="font-medium">{chartMode === "cost" ? "Cost (dashed, square markers)" : "Tokens (solid, circle markers)"}</span>
        </span>
        <span className="ms-auto flex flex-wrap items-center gap-3">
          {loading && (loaded || data.length > 0) && <span role="status">Refreshing…</span>}
          {!loading && lastUpdated && (
            <span role="status" title={new Date(lastUpdated).toLocaleString()}>
              Updated <span className="font-mono tabular-nums">{formatClock(lastUpdated)}</span>
            </span>
          )}
          {!loading && !lastUpdated && loaded && <span>Refresh time not recorded</span>}
        </span>
      </div>
      {error && <div role="alert" className="text-sm text-[var(--danger)]">{error} <button type="button" className="inline-flex min-h-[var(--touch-min)] items-center px-2 underline" onClick={fetchData}>Retry</button></div>}
      {loading && !loaded && !data.length && !error ? (
        <div className="space-y-3 py-3" role="status" aria-busy="true">
          <span className="sr-only">Loading usage trend</span>
          {Array.from({ length: 5 }, (_, index) => <div key={index} aria-hidden="true" className="h-7 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />)}
        </div>
      ) : !hasData ? (
        error ? null : (
          <div className="usage-empty h-48">
            <span className="font-medium text-[var(--text)]">
              {chartMode === "cost" ? "No measured cost in this period" : "No token usage in this period"}
            </span>
            <span className="text-sm">
              {chartMode === "cost"
                ? "Switch to Tokens to see traffic, or widen the period."
                : "Widen the period or clear the scope filter."}
            </span>
          </div>
        )
      ) : (
        <div className="w-full min-w-0 max-w-full overflow-hidden">
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "var(--chart-axis)" }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 11, fill: "var(--chart-axis)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={chartMode === "tokens" ? fmtCompactTokens : fmtCost}
              width={50}
            />
            <Tooltip
              isAnimationActive={false}
              content={<TrendTooltip chartMode={chartMode} />}
              contentStyle={{
                backgroundColor: "var(--surface-raised)",
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-control)",
                fontSize: "12px",
                color: "var(--text)",
              }}
              labelStyle={{ color: "var(--text-muted)" }}
              itemStyle={{ color: "var(--text)", fontFamily: "var(--font-data)" }}
              formatter={(value, name) =>
                name === "tokens" ? [fmtCompactTokens(value), "Tokens"] : [fmtCost(value), "Cost"]
              }
            />
            {chartMode === "tokens" ? (
              <Area
                type="monotone"
                dataKey="tokens"
                stroke="var(--chart-series-primary)"
                strokeWidth={2}
                strokeDasharray="0"
                fill="var(--chart-series-primary)"
                fillOpacity={0.12}
                dot={<SeriesMarker shape={markerShape} color={primaryColor} />}
                activeDot={<SeriesMarker shape={markerShape} color={primaryColor} />}
                isAnimationActive={false}
              />
            ) : (
              <Area
                type="monotone"
                dataKey="cost"
                stroke="var(--chart-series-secondary)"
                strokeWidth={2}
                strokeDasharray="6 4"
                fill="var(--chart-series-secondary)"
                fillOpacity={0.12}
                dot={<SeriesMarker shape={markerShape} color={primaryColor} />}
                activeDot={<SeriesMarker shape={markerShape} color={primaryColor} />}
                isAnimationActive={false}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
        </div>
      )}
      {hasData && (() => {
        const metric = chartMode === "tokens" ? "tokens" : "cost";
        const peak = data.reduce((best, point) => (Number(point[metric]) > Number(best[metric]) ? point : best), data[0]);
        const peakValue = chartMode === "tokens" ? fmtCompactTokens(peak[metric]) : fmtCost(peak[metric]);
        return <p className="sr-only">{`Usage trend, ${data.length} points. Peak ${chartMode === "tokens" ? "tokens" : "cost"} ${peakValue} at ${peak.label}.`}</p>;
      })()}
    </div>
  );
}

UsageChart.propTypes = {
  period: PropTypes.string,
  scopeQuery: PropTypes.string,
  viewMode: PropTypes.oneOf(["tokens", "costs"]),
};
