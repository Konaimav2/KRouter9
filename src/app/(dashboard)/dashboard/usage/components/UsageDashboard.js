"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PageHeader,
  DashboardPage,
  Panel,
  PanelBody,
  Button,
  Input,
  SegmentedControl,
  LoadFailedState,
  Loading,
  cn,
} from "@/shared/components";
import { aggregatePerKey } from "./usageMeta.js";
import { providerDisplayName } from "../../quota/quotaUtils";
import OverviewCards from "./OverviewCards";
import UsageChart from "./UsageChart";
import UsageTable from "./UsageTable";
import UsageLogs from "./UsageLogs";
import RequestDetailsTab from "./RequestDetailsTab";
import ProviderTopology from "./ProviderTopology";
import ProviderLimits from "./ProviderLimits";
import {
  formatNumber,
  formatCost,
  formatTimestamp,
} from "./format";

const VIEW_OPTIONS = [
  { value: "overview", label: "Overview" },
  { value: "logs", label: "Logs" },
  { value: "details", label: "Details" },
  { value: "apikeys", label: "API keys" },
];

const PERIOD_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
];

const GROUP_OPTIONS = [
  { value: "provider", label: "Providers" },
  { value: "model", label: "Models" },
  { value: "account", label: "Accounts" },
  { value: "apiKey", label: "API keys" },
  { value: "endpoint", label: "Endpoints" },
];

const EMPTY_RANGE = { startDate: "", endDate: "" };

function rangeErrorOf(startValue, endValue) {
  if (!startValue || !endValue) return "Choose both Start and End.";
  const start = new Date(startValue);
  const end = new Date(endValue);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return "Choose valid Start and End times.";
  }
  if (start > end) return "Start must not be after End.";
  if (end - start > 60 * 86400000) return "Choose a range of 60 days or less.";
  return "";
}

function normalizeBreakdownRows(group, stats) {
  if (!stats) return [];
  const rows = [];
  if (group === "provider") {
    for (const [providerId, entry] of Object.entries(stats.byProvider || {})) {
      const label = providerDisplayName(providerId);
      rows.push({
        key: providerId,
        name: label,
        sub: label !== providerId ? providerId : "",
        provider: label,
        requests: entry.requests,
        promptTokens: entry.promptTokens,
        cachedTokens: entry.cachedTokens,
        completionTokens: entry.completionTokens,
        totalTokens: (Number(entry.promptTokens) || 0) + (Number(entry.completionTokens) || 0),
        cost: entry.cost,
        lastUsed: null,
      });
    }
    return rows;
  }
  if (group === "model") {
    for (const [key, entry] of Object.entries(stats.byModel || {})) {
      rows.push({
        key,
        name: entry.rawModel || key,
        sub: "",
        provider: entry.provider || "",
        requests: entry.requests,
        promptTokens: entry.promptTokens,
        cachedTokens: entry.cachedTokens,
        completionTokens: entry.completionTokens,
        totalTokens: (Number(entry.promptTokens) || 0) + (Number(entry.completionTokens) || 0),
        cost: entry.cost,
        lastUsed: entry.lastUsed || null,
      });
    }
    return rows;
  }
  if (group === "account") {
    for (const [key, entry] of Object.entries(stats.byAccount || {})) {
      rows.push({
        key,
        name: entry.rawModel || key,
        sub: "",
        provider: entry.provider || "",
        account: entry.accountName || entry.connectionId || "",
        requests: entry.requests,
        promptTokens: entry.promptTokens,
        cachedTokens: entry.cachedTokens,
        completionTokens: entry.completionTokens,
        totalTokens: (Number(entry.promptTokens) || 0) + (Number(entry.completionTokens) || 0),
        cost: entry.cost,
        lastUsed: entry.lastUsed || null,
      });
    }
    return rows;
  }
  if (group === "endpoint") {
    for (const [key, entry] of Object.entries(stats.byEndpoint || {})) {
      const provider = entry.provider || "";
      rows.push({
        key,
        name: entry.endpoint || key,
        sub: [entry.rawModel, provider].filter(Boolean).join(", "),
        provider,
        requests: entry.requests,
        promptTokens: entry.promptTokens,
        cachedTokens: entry.cachedTokens,
        completionTokens: entry.completionTokens,
        totalTokens: (Number(entry.promptTokens) || 0) + (Number(entry.completionTokens) || 0),
        cost: entry.cost,
        lastUsed: entry.lastUsed || null,
      });
    }
    return rows;
  }
  if (group === "apiKey") {
    const aggregated = aggregatePerKey(stats.byApiKey);
    for (const entry of aggregated) {
      rows.push({
        key: entry.keyName,
        name: entry.keyName,
        sub: entry.apiKeyMasked || "",
        provider: (entry.providers || []).join(", "),
        requests: entry.requests,
        promptTokens: entry.promptTokens,
        cachedTokens: entry.cachedTokens,
        completionTokens: entry.completionTokens,
        totalTokens: entry.totalTokens,
        cost: entry.cost,
        lastUsed: entry.lastUsed || null,
      });
    }
    return rows;
  }
  return rows;
}

function buildColumns(group) {
  const columns = [
    {
      key: "name",
      label:
        group === "provider" ? "Provider" :
        group === "model" || group === "account" ? "Model" :
        group === "endpoint" ? "Endpoint" : "API key",
      sortValue: (row) => row.name || "",
      render: (row) => (
        <span className="block min-w-0">
          <span className="block truncate text-[var(--text)]">{row.name || "N/A"}</span>
          {row.sub ? <span className="block truncate text-xs text-[var(--text-muted)]">{row.sub}</span> : null}
        </span>
      ),
    },
  ];
  if (group !== "provider") {
    columns.push({
      key: "provider",
      label: "Provider",
      render: (row) => <span className="block max-w-[12rem] truncate" title={row.provider || undefined}>{row.provider || "N/A"}</span>,
      sortValue: (row) => row.provider || "",
    });
  }
  if (group === "account") {
    columns.push({
      key: "account",
      label: "Account",
      render: (row) => <span className="block max-w-[12rem] truncate" title={row.account || undefined}>{row.account || "N/A"}</span>,
      sortValue: (row) => row.account || "",
    });
  }
  columns.push(
    {
      key: "requests",
      label: "Requests",
      numeric: true,
      render: (row) => formatNumber(row.requests),
      sortValue: (row) => Number(row.requests) || 0,
    },
    {
      key: "promptTokens",
      label: "Input",
      numeric: true,
      render: (row) => formatNumber(row.promptTokens),
      sortValue: (row) => Number(row.promptTokens) || 0,
    },
    {
      key: "cachedTokens",
      label: "Cached",
      numeric: true,
      render: (row) => formatNumber(row.cachedTokens),
      sortValue: (row) => Number(row.cachedTokens) || 0,
    },
    {
      key: "completionTokens",
      label: "Output",
      numeric: true,
      render: (row) => formatNumber(row.completionTokens),
      sortValue: (row) => Number(row.completionTokens) || 0,
    },
    {
      key: "totalTokens",
      label: "Total",
      numeric: true,
      render: (row) => formatNumber(row.totalTokens),
      sortValue: (row) => Number(row.totalTokens) || 0,
    },
    {
      key: "cost",
      label: "Cost",
      numeric: true,
      render: (row) => formatCost(row.cost),
      sortValue: (row) => Number(row.cost) || 0,
    },
    {
      key: "lastUsed",
      label: "Last used",
      render: (row) => <span className="whitespace-nowrap">{row.lastUsed ? formatTimestamp(row.lastUsed) : "Not recorded"}</span>,
      sortValue: (row) => (row.lastUsed ? new Date(row.lastUsed).getTime() : 0),
    }
  );
  return columns;
}

export default function UsageDashboard() {
  const [view, setView] = useState("overview");
  const [period, setPeriod] = useState("today");
  const [draftRange, setDraftRange] = useState(EMPTY_RANGE);
  const [appliedRange, setAppliedRange] = useState(EMPTY_RANGE);
  const [rangeError, setRangeError] = useState("");
  const [breakdownGroup, setBreakdownGroup] = useState("provider");

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const [streamState, setStreamState] = useState("connecting");
  const [lastUpdate, setLastUpdate] = useState(0);

  const appliedCustom = Boolean(appliedRange.startDate && appliedRange.endDate);
  const query = useMemo(() => {
    if (!appliedCustom) return `period=${period}`;
    const start = new Date(appliedRange.startDate);
    const end = new Date(appliedRange.endDate);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return `period=${period}`;
    return `period=${period}&startDate=${encodeURIComponent(start.toISOString())}&endDate=${encodeURIComponent(end.toISOString())}`;
  }, [appliedCustom, appliedRange, period]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatsLoading(true);
    setStatsError("");
    setStats(null);
    (async () => {
      try {
        const res = await fetch(`/api/usage/stats?${query}`, { signal: controller.signal, cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        if (cancelled) return;
        setStats(data || {});
      } catch (err) {
        if (err?.name === "AbortError") return;
        if (cancelled) return;
        setStatsError(err?.message || "network error");
        setStats(null);
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [query, refreshTick]);

  const applyStreamFrame = useCallback((msg) => {
    if (!msg || typeof msg !== "object") return;
    const liveKeys = ["activeRequests", "recentRequests", "errorProvider", "pending", "last10Minutes"];
    const live = {};
    for (const key of liveKeys) {
      if (msg[key] !== undefined) live[key] = msg[key];
    }
    setStats((prev) => {
      if (!prev) return prev;
      // The stream sends all-time totals; the scoped read owns period totals.
      // Merge only live fields so a 7 day view never shows all-time totals.
      return { ...prev, ...live };
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let source = null;
    let retryTimer = null;
    let retryCount = 0;

    const connect = () => {
      if (cancelled) return;
      source = new EventSource("/api/usage/stream");
      source.onopen = () => {
        if (cancelled) return;
        retryCount = 0;
        setStreamState("connected");
      };
      source.onmessage = (event) => {
        if (cancelled) return;
        let msg = null;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        setLastUpdate(Date.now());
        applyStreamFrame(msg);
      };
      source.onerror = () => {
        if (cancelled) return;
        const readyState = source?.readyState;
        if (readyState === 2) {
          source?.close();
          if (retryCount >= 3) {
            setStreamState("disconnected");
            return;
          }
          retryCount += 1;
          setStreamState("reconnecting");
          retryTimer = setTimeout(connect, 1500 * retryCount);
        } else {
          setStreamState("reconnecting");
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, [applyStreamFrame]);

  const handlePeriodChange = (value) => {
    setPeriod(value);
    setDraftRange(EMPTY_RANGE);
    setAppliedRange(EMPTY_RANGE);
    setRangeError("");
  };

  const handleApplyRange = (event) => {
    event.preventDefault();
    const error = rangeErrorOf(draftRange.startDate, draftRange.endDate);
    if (error) {
      setRangeError(error);
      return;
    }
    setRangeError("");
    setAppliedRange({ ...draftRange });
  };

  const breakdownStats = useMemo(() => {
    if (!stats) {
      return { provider: 0, model: 0, account: 0, apiKey: 0, endpoint: 0 };
    }
    return {
      provider: Object.keys(stats.byProvider || {}).length,
      model: Object.keys(stats.byModel || {}).length,
      account: Object.keys(stats.byAccount || {}).length,
      apiKey: aggregatePerKey(stats.byApiKey).length,
      endpoint: Object.keys(stats.byEndpoint || {}).length,
    };
  }, [stats]);

  const breakdownRows = useMemo(
    () => normalizeBreakdownRows(breakdownGroup, stats),
    [breakdownGroup, stats]
  );
  const breakdownColumns = useMemo(() => buildColumns(breakdownGroup), [breakdownGroup]);

  const apiKeyRows = useMemo(() => normalizeBreakdownRows("apiKey", stats), [stats]);

  const showRangeControls = view === "overview" || view === "apikeys";
  const retryingStats = statsLoading;

  const groupChips = (
    <div role="group" aria-label="Breakdown grouping" className="flex flex-wrap items-center gap-1.5">
      {GROUP_OPTIONS.map((option) => {
        const active = breakdownGroup === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => setBreakdownGroup(option.value)}
            className={cn(
              "hit-target inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors",
              active
                ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            )}
          >
            {option.label}
            <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 text-[11px] text-[var(--text-muted)]">
              {breakdownStats[option.value]}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Observe"
        title="Usage"
        description="Recorded gateway usage for the selected range."
        actions={
          <Button
            variant="secondary"
            icon="refresh"
            onClick={() => setRefreshTick((tick) => tick + 1)}
            disabled={statsLoading}
          >
            {statsLoading ? "Refreshing..." : "Refresh"}
          </Button>
        }
      />

      <div className="flex min-w-0 flex-col gap-4">
        <Panel>
          <PanelBody className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-start">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-micro font-semibold uppercase text-[var(--text-muted)]">View</span>
                <div className="max-w-full overflow-x-auto">
                  <SegmentedControl
                    options={VIEW_OPTIONS}
                    value={view}
                    onChange={setView}
                    aria-label="Usage view"
                  />
                </div>
              </div>
              {showRangeControls ? (
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-micro font-semibold uppercase text-[var(--text-muted)]">Range</span>
                  <div className="max-w-full overflow-x-auto">
                    <SegmentedControl
                      options={PERIOD_OPTIONS}
                      value={appliedCustom ? "" : period}
                      onChange={handlePeriodChange}
                      aria-label="Usage range"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {showRangeControls ? (
              <form
                onSubmit={handleApplyRange}
                className="grid min-w-0 grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                aria-label="Custom usage range"
              >
                <Input
                  label="Start"
                  type="datetime-local"
                  value={draftRange.startDate}
                  onChange={(event) => setDraftRange((prev) => ({ ...prev, startDate: event.target.value }))}
                  className="[color-scheme:light] dark:[color-scheme:dark]"
                />
                <Input
                  label="End"
                  type="datetime-local"
                  value={draftRange.endDate}
                  onChange={(event) => setDraftRange((prev) => ({ ...prev, endDate: event.target.value }))}
                  className="[color-scheme:light] dark:[color-scheme:dark]"
                />
                <Button type="submit" variant="secondary">
                  Apply range
                </Button>
                <p className="m-0 text-xs leading-5 text-[var(--text-muted)] sm:col-span-3">
                  Local time, up to 60 days.{" "}
                  {appliedCustom
                    ? "Custom range applied. Choose a preset range to reset."
                    : "Choose Start and End, then apply."}
                </p>
                {rangeError ? (
                  <p role="alert" className="m-0 text-sm text-[var(--danger)] sm:col-span-3">
                    {rangeError} Apply a valid range or choose a preset.
                  </p>
                ) : null}
              </form>
            ) : null}
          </PanelBody>
        </Panel>

        {view === "logs" ? <UsageLogs /> : null}
        {view === "details" ? <RequestDetailsTab /> : null}

        {view === "overview" ? (
          statsError ? (
            <LoadFailedState
              title="Usage stats could not be loaded"
              message={`${statsError}. Retry to load usage for this range.`}
              onRetry={() => setRefreshTick((tick) => tick + 1)}
              retrying={retryingStats}
            />
          ) : statsLoading || !stats ? (
            <Loading label="Loading usage stats" rows={4} />
          ) : (
            <>
              <OverviewCards stats={stats} />
              <UsageChart
                query={query}
                validRange
                streamState={streamState}
                lastUpdate={lastUpdate}
              />
              <UsageTable
                title={`Breakdown by ${GROUP_OPTIONS.find((option) => option.value === breakdownGroup)?.label.toLowerCase() || breakdownGroup}`}
                filterBar={groupChips}
                columns={breakdownColumns}
                rows={breakdownRows}
                initialSortBy={breakdownGroup === "provider" ? "totalTokens" : "cost"}
                emptyTitle="No usage recorded for this range."
                emptyMessage="Requests recorded on the gateway appear in this breakdown once they match the selected range and dates."
                emptyActionLabel="Refresh stats"
                onEmptyAction={() => setRefreshTick((tick) => tick + 1)}
                minWidthClass="min-w-[860px]"
              />
              <ProviderTopology stats={stats} />
              <ProviderLimits />
            </>
          )
        ) : null}

        {view === "apikeys" ? (
          statsError ? (
            <LoadFailedState
              title="Usage stats could not be loaded"
              message={`${statsError}. Retry to load API key usage.`}
              onRetry={() => setRefreshTick((tick) => tick + 1)}
              retrying={retryingStats}
            />
          ) : statsLoading || !stats ? (
            <Loading label="Loading API key usage" rows={4} />
          ) : (
            <UsageTable
              title="Usage by API key"
              columns={buildColumns("apiKey")}
              rows={apiKeyRows}
              initialSortBy="cost"
              emptyTitle="No API key usage recorded for this range."
              emptyMessage="Recorded requests with a gateway key or the local no-key path appear here."
              emptyActionLabel="Refresh stats"
              onEmptyAction={() => setRefreshTick((tick) => tick + 1)}
              minWidthClass="min-w-[820px]"
            />
          )
        ) : null}
      </div>
    </DashboardPage>
  );
}
