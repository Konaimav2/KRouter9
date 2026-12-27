"use client";

import { useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Button,
  Icon,
  LoadFailedState,
  Loading,
  cn,
} from "@/shared/components";

function sortValueOf(row, col) {
  if (typeof col.sortValue === "function") return col.sortValue(row);
  return row[col.key];
}

export default function UsageTable({
  title,
  actions,
  filterBar,
  columns,
  rows,
  loading = false,
  error = "",
  onRetry,
  retrying = false,
  emptyTitle = "No usage recorded",
  emptyMessage = "Requests recorded on the gateway appear here once they match this range.",
  emptyActionLabel,
  onEmptyAction,
  initialSortBy,
  initialSortOrder = "desc",
  minWidthClass = "min-w-[760px]",
}) {
  const [sortBy, setSortBy] = useState(initialSortBy || columns[0]?.key || "");
  const [sortOrder, setSortOrder] = useState(initialSortOrder);

  const sortedRows = useMemo(() => {
    const list = Array.isArray(rows) ? rows : [];
    if (!sortBy) return list;
    const column = columns.find((col) => col.key === sortBy);
    if (!column) return list;
    return [...list].sort((a, b) => {
      let left = sortValueOf(a, column);
      let right = sortValueOf(b, column);
      if (left === null || left === undefined || left === "") return 1;
      if (right === null || right === undefined || right === "") return -1;
      if (column.numeric || typeof left === "number" || typeof right === "number") {
        left = Number(left) || 0;
        right = Number(right) || 0;
      } else if (column.sortValue) {
        left = String(left).toLowerCase();
        right = String(right).toLowerCase();
      } else {
        left = String(left).toLowerCase();
        right = String(right).toLowerCase();
      }
      if (left === right) return 0;
      return (left < right ? -1 : 1) * (sortOrder === "asc" ? 1 : -1);
    });
  }, [rows, columns, sortBy, sortOrder]);

  const toggleSort = (key) => {
    if (sortBy === key) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortOrder("desc");
    }
  };

  const count = loading || error ? undefined : sortedRows.length;

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader title={title} count={count} actions={actions} />
      {filterBar ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          {filterBar}
        </div>
      ) : null}
      {loading ? (
        <PanelBody>
          <Loading label={`Loading ${title || "usage table"}`} rows={5} />
        </PanelBody>
      ) : null}
      {!loading && error ? (
        <PanelBody>
          <LoadFailedState
            title={`${title || "Usage table"} could not be loaded`}
            message={`${error}. Retry to load this table.`}
            onRetry={onRetry}
            retrying={retrying}
          />
        </PanelBody>
      ) : null}
      {!loading && !error && sortedRows.length === 0 ? (
        <PanelBody className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <Icon name="query_stats" size={22} />
          </span>
          <p className="m-0 text-sm font-semibold text-[var(--text)]">{emptyTitle}</p>
          <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">{emptyMessage}</p>
          {onEmptyAction ? (
            <Button variant="secondary" size="sm" onClick={onEmptyAction}>
              {emptyActionLabel || "Refresh"}
            </Button>
          ) : null}
        </PanelBody>
      ) : null}
      {!loading && !error && sortedRows.length > 0 ? (
        <div
          className="max-w-full overflow-x-auto"
          role="region"
          aria-label={`${title || "Usage"} table`}
          tabIndex={0}
        >
          <table className={cn("w-full border-collapse text-start text-[13px]", minWidthClass)}>
            <thead>
              <tr>
                {columns.map((col, index) => {
                  const isSorted = sortBy === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={isSorted ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
                      className={cn(
                        "sticky top-0 z-10 whitespace-nowrap border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 font-medium text-[var(--text-muted)]",
                        col.numeric ? "text-end" : "text-start",
                        index === 0 && "min-[480px]:sticky min-[480px]:start-0 z-20"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          "hit-target inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-compact)] text-[13px] font-medium hover:text-[var(--text)]",
                          col.numeric && "justify-end"
                        )}
                        title={`Sort by ${col.label}`}
                      >
                        <span>{col.label}</span>
                        <Icon
                          name={isSorted ? (sortOrder === "asc" ? "arrow_upward" : "arrow_downward") : "unfold_more"}
                          size={14}
                          className={isSorted ? "text-[var(--accent)]" : "opacity-60"}
                        />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row, rowIndex) => (
                <tr
                  key={row.key ?? rowIndex}
                  className="group border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-hover)]"
                >
                  {columns.map((col, colIndex) => {
                    const raw = col.render ? col.render(row) : row[col.key];
                    const empty = raw === null || raw === undefined || raw === "";
                    return (
                      <td
                        key={col.key}
                        className={cn(
                          "px-3 py-2 align-middle",
                          col.numeric ? "text-end" : "text-start",
                          (col.mono || col.numeric) && "data-text",
                          colIndex === 0 &&
                            "bg-[var(--surface)] group-hover:bg-[var(--surface-hover)] min-[480px]:sticky min-[480px]:start-0 z-10 min-[480px]:max-w-[min(14rem,36vw)] truncate whitespace-nowrap"
                        )}
                      >
                        {empty ? (
                          <span className={cn((col.mono || col.numeric) && "data-text", "text-[var(--text-muted)]")}>N/A</span>
                        ) : (
                          raw
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Panel>
  );
}

UsageTable.propTypes = {
  title: PropTypes.string,
  actions: PropTypes.node,
  filterBar: PropTypes.node,
  columns: PropTypes.arrayOf(PropTypes.object).isRequired,
  rows: PropTypes.array,
  loading: PropTypes.bool,
  error: PropTypes.string,
  onRetry: PropTypes.func,
  retrying: PropTypes.bool,
  emptyTitle: PropTypes.string,
  emptyMessage: PropTypes.string,
  emptyActionLabel: PropTypes.string,
  onEmptyAction: PropTypes.func,
  initialSortBy: PropTypes.string,
  initialSortOrder: PropTypes.string,
  minWidthClass: PropTypes.string,
};
