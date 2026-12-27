"use client";

import PropTypes from "prop-types";
import { Panel } from "@/shared/components";
import { formatNumber, formatCost } from "./format";

export default function OverviewCards({ stats }) {
  if (!stats) return null;

  const activeCount = Array.isArray(stats.activeRequests)
    ? stats.activeRequests.reduce((sum, item) => sum + (Number(item.count) || 0), 0)
    : null;

  const cells = [
    { label: "Total requests", value: formatNumber(stats.totalRequests) },
    { label: "Prompt tokens", value: formatNumber(stats.totalPromptTokens) },
    { label: "Cached tokens", value: formatNumber(stats.totalCachedTokens) },
    { label: "Completion tokens", value: formatNumber(stats.totalCompletionTokens) },
    { label: "Estimated cost", value: formatCost(stats.totalCost) },
    { label: "Active now", value: activeCount === null ? "N/A" : formatNumber(activeCount) },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Panel className="min-w-0 overflow-hidden">
        <dl className="m-0 grid grid-cols-2 gap-px bg-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6">
          {cells.map((cell) => (
            <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] px-4 py-3">
              <dt className="text-micro uppercase text-[var(--text-muted)]">{cell.label}</dt>
              <dd className="data-text m-0 break-words text-[20px] leading-6 font-semibold text-[var(--text)] sm:text-[22px] sm:leading-7">{cell.value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      {stats.errorProvider ? (
        <p
          role="status"
          className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm text-[var(--text)]"
        >
          Recent provider errors from <span className="data-text font-medium">{stats.errorProvider}</span>.
        </p>
      ) : null}
    </div>
  );
}

OverviewCards.propTypes = {
  stats: PropTypes.object,
};
