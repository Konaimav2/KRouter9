"use client";

import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import PropTypes from "prop-types";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function fmtTime(iso) {
  if (!iso) return "Never";
  const diffMins = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
  return new Date(iso).toLocaleDateString();
}

function SortIcon({ field, currentSort, currentOrder }) {
  if (currentSort !== field) return <ArrowUpDown aria-hidden="true" className="ml-1 inline opacity-30" size={14} />;
  return currentOrder === "asc"
    ? <ArrowUp aria-hidden="true" className="ml-1 inline" size={14} />
    : <ArrowDown aria-hidden="true" className="ml-1 inline" size={14} />;
}

SortIcon.propTypes = {
  field: PropTypes.string.isRequired,
  currentSort: PropTypes.string.isRequired,
  currentOrder: PropTypes.string.isRequired,
};

/**
 * Render 3 token or cost cells based on viewMode
 */
function ValueCells({ item, viewMode, isSummary = false }) {
  if (viewMode === "tokens") {
    return (
      <>
        <td className="px-6 py-3 text-right text-text-muted">
          {isSummary && item.promptTokens === undefined ? "—" : fmt(item.promptTokens)}
        </td>
        <td className="px-6 py-3 text-right text-text-muted">
          {item.cachedTokens ? fmt(item.cachedTokens) : "—"}
        </td>
        <td className="px-6 py-3 text-right text-text-muted">
          {isSummary && item.completionTokens === undefined ? "—" : fmt(item.completionTokens)}
        </td>
        <td className="px-6 py-3 text-right font-medium">
          {fmt(item.totalTokens)}
        </td>
      </>
    );
  }
  return (
    <>
      <td className="px-6 py-3 text-right text-text-muted">
        {isSummary && item.inputCost === undefined ? "—" : fmtCost(item.inputCost)}
      </td>
      <td className="px-6 py-3 text-right text-text-muted">
        {item.cachedCost ? fmtCost(item.cachedCost) : "—"}
      </td>
      <td className="px-6 py-3 text-right text-text-muted">
        {isSummary && item.outputCost === undefined ? "—" : fmtCost(item.outputCost)}
      </td>
      <td className="px-6 py-3 text-right font-medium text-warning">
        {fmtCost(item.totalCost || item.cost)}
      </td>
    </>
  );
}

ValueCells.propTypes = {
  item: PropTypes.object.isRequired,
  viewMode: PropTypes.string.isRequired,
  isSummary: PropTypes.bool,
};

/**
 * Reusable sortable usage table with expandable group rows.
 *
 * @param {object} props
 * @param {string} props.title - Table title
 * @param {Array} props.columns - Column definitions [{field, label}]
 * @param {Array} props.groupedData - Grouped data from groupDataByKey
 * @param {string} props.tableType - Table type key for sort URL params
 * @param {string} props.sortBy - Current sort field
 * @param {string} props.sortOrder - Current sort order
 * @param {function} props.onToggleSort - Sort toggle handler
 * @param {string} props.viewMode - "tokens" or "costs"
 * @param {string} props.storageKey - localStorage key for expanded state
 * @param {function} props.renderGroupLabel - Render group summary first cell content
 * @param {function} props.renderDetailCells - Render detail row custom cells (before value cells)
 * @param {function} props.renderSummaryCells - Render summary row cells after group label (placeholder cols)
 * @param {string} props.emptyMessage - Empty state message
 */
export default function UsageTable({
  title,
  columns,
  groupedData,
  tableType,
  sortBy,
  sortOrder,
  onToggleSort,
  viewMode,
  storageKey,
  renderDetailCells,
  renderSummaryCells,
  emptyMessage,
}) {
  const [expanded, setExpanded] = useState(new Set());

  // Load expanded state from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      // Restore the user-controlled expansion state after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setExpanded(new Set(JSON.parse(saved)));
    } catch (e) {
      console.error(`Failed to load ${storageKey}:`, e);
    }
  }, [storageKey]);

  // Save expanded state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...expanded]));
    } catch (e) {
      console.error(`Failed to save ${storageKey}:`, e);
    }
  }, [expanded, storageKey]);

  const toggleGroup = useCallback((groupKey) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(groupKey) ? next.delete(groupKey) : next.add(groupKey);
      return next;
    });
  }, []);

  const valueColumns = useMemo(() => {
    if (viewMode === "tokens") {
      return [
        { field: "promptTokens", label: "Token In" },
        { field: "cachedTokens", label: "Cached" },
        { field: "completionTokens", label: "Token Out" },
        { field: "totalTokens", label: "Total tokens" },
      ];
    }
    return [
      { field: "inputCost", label: "Input Cost" },
      { field: "cachedCost", label: "Cached Cost" },
      { field: "outputCost", label: "Output Cost" },
      { field: "cost", label: "Total Cost" },
    ];
  }, [viewMode]);

  const totalColSpan = columns.length + valueColumns.length;

  return (
    <div className="min-w-0 max-w-full overflow-hidden">
      <div className="p-4 border-b border-border bg-surface-2/50">
        <h3 className="font-semibold">{title}</h3>
      </div>
      <div className="w-full max-w-full overflow-x-auto overscroll-x-contain" tabIndex={0} role="region" aria-label="Usage breakdown table">
        <table className="usage-table w-full text-sm text-left">
          <thead className="bg-[var(--table-header-bg)] text-text-muted uppercase text-xs">
            <tr>
              {columns.map((col) => (
                <th key={col.field} aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"} className={`px-6 py-3 hover:bg-[var(--color-surface-hover)] ${col.align === "right" ? "text-right" : ""}`}><button type="button" className="min-h-[var(--touch-min)] min-w-11 w-full text-inherit" onClick={() => onToggleSort(tableType, col.field)}>{col.label}{" "}<SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} /></button></th>
              ))}
              {valueColumns.map((col) => (
                <th key={col.field} aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"} className="px-6 py-3 text-right hover:bg-[var(--color-surface-hover)]"><button type="button" className="min-h-[var(--touch-min)] min-w-11 w-full text-inherit" onClick={() => onToggleSort(tableType, col.field)}>{col.label}{" "}<SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} /></button></th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {groupedData.map((group) => (
              <Fragment key={group.groupKey}>
                {/* Group summary row */}
                <tr className="group-summary hover:bg-[var(--color-surface-hover)] transition-colors">
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2">
                      <button type="button" aria-expanded={expanded.has(group.groupKey)} aria-label={`${expanded.has(group.groupKey) ? "Hide" : "Show"} ${group.groupKey} details`} onClick={() => toggleGroup(group.groupKey)} className="inline-flex min-h-[var(--touch-min)] items-center gap-2 text-left focus-visible:shadow-[var(--focus-ring)]"><ChevronRight aria-hidden="true" size={18} className={`text-[var(--color-text-muted)] transition-transform ${expanded.has(group.groupKey) ? "rotate-90" : ""}`} /><span className={`font-medium transition-colors ${group.summary.pending > 0 ? "text-[var(--color-primary)]" : ""}`}>{group.groupKey}</span></button>
                    </div>
                  </td>
                  {renderSummaryCells(group)}
                  <ValueCells item={group.summary} viewMode={viewMode} isSummary />
                </tr>
                {/* Detail rows */}
                {expanded.has(group.groupKey) && group.items.map((item) => (
                  <tr
                    key={`detail-${item.key}`}
                    className="group-detail hover:bg-surface-2/20 transition-colors"
                  >
                    {renderDetailCells(item)}
                    <ValueCells item={item} viewMode={viewMode} />
                  </tr>
                ))}
              </Fragment>
            ))}
            {groupedData.length === 0 && (
              <tr>
                <td colSpan={totalColSpan} className="px-6 py-8 text-center text-text-muted">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

UsageTable.propTypes = {
  title: PropTypes.string.isRequired,
  columns: PropTypes.arrayOf(PropTypes.shape({
    field: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    align: PropTypes.string,
  })).isRequired,
  groupedData: PropTypes.array.isRequired,
  tableType: PropTypes.string.isRequired,
  sortBy: PropTypes.string.isRequired,
  sortOrder: PropTypes.string.isRequired,
  onToggleSort: PropTypes.func.isRequired,
  viewMode: PropTypes.string.isRequired,
  storageKey: PropTypes.string.isRequired,
  renderDetailCells: PropTypes.func.isRequired,
  renderSummaryCells: PropTypes.func.isRequired,
  emptyMessage: PropTypes.string.isRequired,
};

// Re-export utilities for use in UsageStats orchestrator
export { fmt, fmtCost, fmtTime };
