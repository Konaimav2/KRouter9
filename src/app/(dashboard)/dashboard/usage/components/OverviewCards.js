"use client";

import PropTypes from "prop-types";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

export default function OverviewCards({ stats, viewMode = "tokens", density = "comfortable" }) {
  const costs = viewMode === "costs";
  // Match the breakdown's cache-inclusive proportional cost estimates.
  const totalTokens = (stats.totalPromptTokens || 0) + (stats.totalCompletionTokens || 0);
  const unitCost = totalTokens ? (stats.totalCost || 0) / totalTokens : 0;
  const metrics = [
    ["Total Requests", fmt(stats.totalRequests), "", "Calls recorded in this scope"],
    [costs ? "Input Cost" : "Input Tokens", costs ? fmtCost(Math.max(0, (stats.totalPromptTokens || 0) - (stats.totalCachedTokens || 0)) * unitCost) : fmt(stats.totalPromptTokens), "text-[var(--success)]", "Fresh input"],
    [costs ? "Cached Cost" : "Cached Tokens", costs ? fmtCost((stats.totalCachedTokens || 0) * unitCost) : fmt(stats.totalCachedTokens), "text-[var(--info)]", "Reused context"],
    [costs ? "Output Cost" : "Output Tokens", costs ? fmtCost((stats.totalCompletionTokens || 0) * unitCost) : fmt(stats.totalCompletionTokens), "text-[var(--danger)]", "Completion"],
    [costs ? "Total Cost" : "Total Tokens", costs ? fmtCost(stats.totalCost) : fmt(totalTokens), costs ? "text-[var(--warning)]" : "", costs ? "Estimated, not actual billing" : "Input plus output"],
  ];
  const compact = density === "compact";
  return <div data-density={density} className="usage-metrics min-w-0">
    {metrics.map(([label, value, tone, hint], index) => <div key={label} className={`flex min-w-0 flex-col gap-1 ${compact ? "px-3 py-2" : "px-4 py-3"}`}>
      <span className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">{label}</span>
      <span className={`break-all font-mono font-bold tabular-nums ${compact ? "text-xl" : "text-2xl"} ${tone}`}>{value}</span>
      <span className="text-xs text-[var(--text-muted)]">{costs && index === 4 ? "Estimated, not actual billing" : hint}</span>
    </div>)}
  </div>;
}

OverviewCards.propTypes = {
  stats: PropTypes.object.isRequired,
  viewMode: PropTypes.oneOf(["tokens", "costs"]),
  density: PropTypes.oneOf(["comfortable", "compact"]),
};
