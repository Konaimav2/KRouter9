"use client";

import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import PropTypes from "prop-types";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;
const slugify = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "group";

function fmtTime(iso) {
  if (!iso) return "Not recorded";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  const diffMins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
  return date.toLocaleDateString();
}

function SortIcon({ field, currentSort, currentOrder }) {
  if (currentSort !== field) return <ArrowUpDown aria-hidden="true" className="ms-1 inline opacity-30" size={14} />;
  return currentOrder === "asc"
    ? <ArrowUp aria-hidden="true" className="ms-1 inline" size={14} />
    : <ArrowDown aria-hidden="true" className="ms-1 inline" size={14} />;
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
        <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
          {isSummary && item.promptTokens === undefined ? "N/A" : fmt(item.promptTokens)}
        </td>
        <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
          {item.cachedTokens ? fmt(item.cachedTokens) : "N/A"}
        </td>
        <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
          {isSummary && item.completionTokens === undefined ? "N/A" : fmt(item.completionTokens)}
        </td>
        <td className="px-3 py-2 text-end font-mono font-medium tabular-nums text-[var(--text)]">
          {fmt(item.totalTokens)}
        </td>
      </>
    );
  }
  return (
    <>
      <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
        {isSummary && item.inputCost === undefined ? "N/A" : fmtCost(item.inputCost)}
      </td>
      <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
        {item.cachedCost ? fmtCost(item.cachedCost) : "N/A"}
      </td>
      <td className="px-3 py-2 text-end font-mono tabular-nums text-[var(--text-muted)]">
        {isSummary && item.outputCost === undefined ? "N/A" : fmtCost(item.outputCost)}
      </td>
      <td className="px-3 py-2 text-end font-mono font-medium tabular-nums text-[var(--warning)]">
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
      {title ? (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3">
          <h3 className="usage-panel__title">{title}</h3>
        </div>
      ) : null}
      <div className="usage-table-scroll w-full max-w-full overflow-x-auto overscroll-x-contain" tabIndex={0} role="region" aria-label="Usage breakdown table">
        <table className="usage-table usage-data-table w-full text-start">
          <caption className="sr-only">Usage breakdown by group</caption>
          <thead className="text-[var(--text-muted)]">
            <tr>
              {columns.map((col) => (
                <th key={col.field} scope="col" aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"} className={`px-3 py-2 hover:bg-[var(--surface-hover)] ${col.align === "right" ? "text-end" : "text-start"}`}><button type="button" className="min-h-[var(--touch-min)] min-w-11 w-full text-inherit" onClick={() => onToggleSort(tableType, col.field)}>{col.label}{" "}<SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} /></button></th>
              ))}
              {valueColumns.map((col) => (
                <th key={col.field} scope="col" aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"} className="px-3 py-2 text-end hover:bg-[var(--surface-hover)]"><button type="button" className="min-h-[var(--touch-min)] min-w-11 w-full text-inherit" onClick={() => onToggleSort(tableType, col.field)}>{col.label}{" "}<SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} /></button></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupedData.map((group) => {
              // Accessible disclosure: aria-expanded/aria-controls live on the
              // button inside the cell, never on the <tr> itself. A table row
              // has an implicit "row" role axe rejects aria-expanded on, so
              // the toggle state is owned entirely by the interactive control.
              const groupPanelId = `usage-group-${tableType}-${slugify(group.groupKey)}`;
              const isExpanded = expanded.has(group.groupKey);
              return (
                <Fragment key={group.groupKey}>
                  {/* Group summary row */}
                  <tr className="group-summary border-t border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]">
                    <td className="px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <button type="button" aria-expanded={isExpanded} aria-controls={isExpanded ? groupPanelId : undefined} aria-label={`${isExpanded ? "Hide" : "Show"} ${group.groupKey} details`} onClick={() => toggleGroup(group.groupKey)} className="inline-flex min-h-[var(--touch-min)] items-center gap-2 text-start">
                          <ChevronRight aria-hidden="true" size={18} className={`shrink-0 text-[var(--text-muted)] transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                          <span className={`truncate font-medium ${group.summary.pending > 0 ? "text-[var(--accent)]" : "text-[var(--text)]"}`}>{group.groupKey}</span>
                        </button>
                      </div>
                    </td>
                    {renderSummaryCells(group)}
                    <ValueCells item={group.summary} viewMode={viewMode} isSummary />
                  </tr>
                  {/* Detail rows */}
                  {isExpanded && group.items.map((item, index) => (
                    <tr
                      key={`detail-${item.key}`}
                      id={index === 0 ? groupPanelId : undefined}
                      className="group-detail border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:bg-[var(--surface-hover)]"
                    >
                      {renderDetailCells(item)}
                      <ValueCells item={item} viewMode={viewMode} />
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            {groupedData.length === 0 && (
              <tr>
                <td colSpan={totalColSpan} className="px-3 py-8 text-center text-[var(--text-muted)]">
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
