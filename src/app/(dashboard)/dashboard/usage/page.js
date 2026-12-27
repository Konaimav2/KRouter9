"use client";

import { Suspense, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { SegmentedControl } from "@/shared/components";
import UsageDashboard from "./components/UsageDashboard";
import UsageLogs from "./components/UsageLogs";
import RequestDetailsTab from "./components/RequestDetailsTab";
import PerKeyUsageSection from "./components/PerKeyUsageSection";

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "60d", label: "60D" },
];

function rangeError(startDate, endDate) {
  if (!startDate || !endDate) return "Choose both Start and End.";
  const start = new Date(startDate); const end = new Date(endDate);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return "Choose valid Start and End dates.";
  if (start > end) return "Start must not be after End.";
  if (end - start > 60 * 86400000) return "Choose a range of 60 days or less.";
  return "";
}

function localDateTime(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const VALUE_MODES = [
  { value: "costs", label: "Costs" },
  { value: "tokens", label: "Tokens" },
];

function UsagePageSkeleton() {
  return (
    <div className="wr-usage flex min-w-0 flex-col gap-[var(--space-6)]" role="status" aria-busy="true">
      <span className="sr-only">Loading usage</span>
      <div className="flex flex-col gap-2">
        <div className="h-8 w-40 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)] opacity-100 starting:opacity-50 motion-reduce:transition-none transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-enter)]" />
        <div className="h-4 w-72 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)] opacity-100 starting:opacity-50 motion-reduce:transition-none transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-enter)]" />
      </div>
      <div className="usage-filter-band">
        <div className="flex flex-wrap gap-3">
          <div className="h-11 w-64 max-w-full rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
          <div className="h-11 w-72 max-w-full rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="h-12 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
          <div className="h-12 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
          <div className="h-12 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
        </div>
      </div>
      <div className="usage-metrics">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2 px-3 py-2">
            <div className="h-3 w-20 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
            <div className="h-7 w-24 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
          </div>
        ))}
      </div>
      <div className="usage-panel">
        <div className="h-14 bg-[var(--surface-muted)]" />
        <div className="h-72 bg-[var(--surface)]" />
      </div>
    </div>
  );
}

export default function UsagePage() {
  return (
    <Suspense fallback={<UsagePageSkeleton />}>
      <UsageContent />
    </Suspense>
  );
}

function UsageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const periodFromUrl = searchParams.get("period");
  const period = PERIODS.some(({ value }) => value === periodFromUrl) ? periodFromUrl : "today";
  const startDate = searchParams.get("startDate") || "";
  const endDate = searchParams.get("endDate") || "";
  const customRange = Boolean(startDate || endDate);
  const urlRangeError = customRange ? rangeError(startDate, endDate) : "";
  const [formError, setFormError] = useState("");
  const scopeParams = new URLSearchParams({ period });
  if (customRange && !urlRangeError) {
    scopeParams.set("startDate", new Date(startDate).toISOString());
    scopeParams.set("endDate", new Date(endDate).toISOString());
  }
  const scopeQuery = scopeParams.toString();
  const modeFromUrl = searchParams.get("mode");
  const mode = VALUE_MODES.some(({ value }) => value === modeFromUrl) ? modeFromUrl : "costs";

  const tabFromUrl = searchParams.get("tab");
  const activeTab = tabFromUrl && ["overview", "logs", "details", "keys"].includes(tabFromUrl)
    ? tabFromUrl
    : "overview";

  const handlePeriodChange = (value) => {
    setFormError("");
    const params = new URLSearchParams(searchParams);
    params.set("period", value);
    params.delete("startDate");
    params.delete("endDate");
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  const handleRangeSubmit = (event) => {
    event.preventDefault();
    const start = event.currentTarget.elements.startDate.value;
    const end = event.currentTarget.elements.endDate.value;
    const error = rangeError(start, end);
    setFormError(error);
    if (error) return;
    const params = new URLSearchParams(searchParams);
    params.set("startDate", new Date(start).toISOString());
    params.set("endDate", new Date(end).toISOString());
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  const handleModeChange = (value) => {
    const params = new URLSearchParams(searchParams);
    params.set("mode", value);
    params.delete("sortBy");
    params.delete("sortOrder");
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  const handleTabChange = (value) => {
    if (value === activeTab) return;
    const params = new URLSearchParams(searchParams);
    params.set("tab", value);
    router.push(`/dashboard/usage?${params.toString()}`, { scroll: false });
  };

  const segmentedClass = "[&>button]:duration-[var(--duration-base)] [&>button]:ease-[var(--ease-standard)] [&>button:focus-visible]:transition-none";
  const showScope = ["overview", "keys"].includes(activeTab);
  const periodLabel = customRange ? "Custom range" : (PERIODS.find((item) => item.value === period)?.label || period);

  return (
    <div className="wr-usage flex min-w-0 flex-col gap-[var(--space-6)]">
      <header className="flex flex-wrap items-end justify-between gap-[var(--space-3)]">
        <div className="min-w-0">
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Usage</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Recorded usage for the selected scope.</p>
        </div>
        <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
          <span className="rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)]">{periodLabel}</span>
          <span className="rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)]">{mode === "costs" ? "Costs" : "Tokens"}</span>
        </p>
      </header>

      <section className="usage-filter-band" aria-label="Usage filters">
        <div className="flex min-w-0 flex-col gap-[var(--space-4)] lg:flex-row lg:flex-wrap lg:items-start">
          <div className="flex w-full min-w-0 max-w-full flex-col gap-1.5 sm:w-auto" role="group" aria-label="View" aria-labelledby="usage-view-group">
            <span id="usage-view-group" className="text-micro font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">View</span>
            <SegmentedControl
              options={[
                { value: "overview", label: "Overview" },
                { value: "logs", label: "Logs" },
                { value: "details", label: "Details" },
                { value: "keys", label: "API keys" },
              ]}
              value={activeTab}
              onChange={handleTabChange}
              className={`w-full max-w-full sm:w-auto ${segmentedClass}`}
            />
          </div>
          {showScope && (
            <div className="flex w-full min-w-0 max-w-full flex-col gap-1.5 sm:w-auto" role="group" aria-label="Range" aria-labelledby="usage-scope-group">
              <span id="usage-scope-group" className="text-micro font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Range</span>
              <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-end">
                {activeTab === "overview" && (
                  <div className="flex min-w-0 max-w-full flex-col gap-1" role="group" aria-label="Usage metric">
                    <SegmentedControl options={VALUE_MODES} value={mode} onChange={handleModeChange} size="sm" className={`w-full max-w-full sm:w-auto ${segmentedClass}`} />
                  </div>
                )}
                <div className="flex min-w-0 max-w-full flex-col gap-1" role="group" aria-label="Usage period">
                  <SegmentedControl options={PERIODS} value={customRange ? "" : period} onChange={handlePeriodChange} size="sm" className={`w-full max-w-full sm:w-auto ${segmentedClass}`} />
                </div>
              </div>
            </div>
          )}
        </div>

        {showScope && (
          <form key={`${startDate}|${endDate}`} onSubmit={handleRangeSubmit} className="grid min-w-0 grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end lg:grid-cols-[minmax(0,22rem)_minmax(0,22rem)_auto]" aria-label="Custom usage range">
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor="usage-start" className="text-sm font-medium text-[var(--text)]">Start</label>
              <input id="usage-start" name="startDate" type="datetime-local" defaultValue={localDateTime(startDate)} required aria-describedby="usage-range-help" className="min-h-[var(--touch-min)] w-full min-w-0 max-w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] [color-scheme:light] sm:text-sm dark:[color-scheme:dark]" />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor="usage-end" className="text-sm font-medium text-[var(--text)]">End</label>
              <input id="usage-end" name="endDate" type="datetime-local" defaultValue={localDateTime(endDate)} required aria-describedby="usage-range-help" className="min-h-[var(--touch-min)] w-full min-w-0 max-w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] [color-scheme:light] sm:text-sm dark:[color-scheme:dark]" />
            </div>
            <button type="submit" className="min-h-[var(--touch-min)] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--accent-wash)] sm:w-auto">Apply range</button>
            <p id="usage-range-help" className="w-full text-sm text-[var(--text-muted)] sm:col-span-3">Local time, up to 60 days. {customRange ? "Custom range selected; choose a preset to reset." : "Choose Start and End, then apply."}</p>
            {(formError || urlRangeError) && <p role="alert" className="w-full text-sm text-[var(--danger)] sm:col-span-3">{formError || urlRangeError} Apply a valid range or choose a preset.</p>}
          </form>
        )}
      </section>

      {/* Overview owns the Breakdown table and trend; Details and API keys render per tab. */}
      {activeTab === "overview" && !urlRangeError && <UsageDashboard period={period} mode={mode} scopeQuery={scopeQuery} />}
      {activeTab === "logs" && <UsageLogs />}
      {activeTab === "details" && <RequestDetailsTab />}
      {activeTab === "keys" && !urlRangeError && <PerKeyUsageSection period={period} scopeQuery={scopeQuery} />}
    </div>
  );
}
