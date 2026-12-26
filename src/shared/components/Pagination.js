"use client";

import { useId } from "react";
import Icon from "@/shared/components/Icon";
import { cn } from "@/shared/utils/cn";
import Button from "./Button";

export default function Pagination({
  currentPage,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  className,
}) {
  const selectId = useId();
  const totalPages = Math.ceil(totalItems / pageSize);
  const startItem = totalItems > 0 ? (currentPage - 1) * pageSize + 1 : 0;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  const getPageNumbers = () => {
    const pages = [];
    const showMax = 5;

    let start = Math.max(1, currentPage - 2);
    let end = Math.min(totalPages, start + showMax - 1);

    if (end - start + 1 < showMax) {
      start = Math.max(1, end - showMax + 1);
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  const pageNumbers = getPageNumbers();

  return (
    <div
      className={cn(
        "wr-pagination flex flex-col items-center justify-between gap-3 px-2 py-4 sm:flex-row",
        className
      )}
    >
      {totalItems > 0 && (
        <div className="text-sm text-[var(--text-muted)]">
          Showing{" "}
          <span className="font-[var(--font-data)] tabular-nums text-[var(--text)]">{startItem}</span>{" "}
          to{" "}
          <span className="font-[var(--font-data)] tabular-nums text-[var(--text)]">{endItem}</span>{" "}
          of{" "}
          <span className="font-[var(--font-data)] tabular-nums text-[var(--text)]">{totalItems}</span>{" "}
          results
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
        {onPageSizeChange && (
          <div className="flex flex-col gap-1">
            <label htmlFor={selectId} className="text-xs font-medium text-[var(--text-muted)]">Rows</label>
            <select
              id={selectId}
              value={pageSize}
              aria-label="Rows per page"
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="min-h-11 cursor-pointer rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:border-[var(--accent)]"
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        )}

        {totalPages > 1 && (
          <nav aria-label="Pagination" className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Previous page"
              onClick={() => onPageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="min-h-11 min-w-11 px-0"
            >
              <Icon name="chevron_left" className="text-[18px]" />
            </Button>

            {pageNumbers[0] > 1 && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onPageChange(1)}
                  className="hidden min-h-11 min-w-11 px-0 sm:inline-flex"
                >
                  1
                </Button>
                {pageNumbers[0] > 2 && (
                  <span aria-hidden="true" className="hidden px-1 text-[var(--text-muted)] sm:inline">...</span>
                )}
              </>
            )}

            {pageNumbers.map((page) => (
              <Button
                key={page}
                variant={currentPage === page ? "primary" : "ghost"}
                size="sm"
                aria-current={currentPage === page ? "page" : undefined}
                onClick={() => onPageChange(page)}
                className={cn(
                  "min-h-11 min-w-11 px-0",
                  currentPage === page ? "inline-flex" : "hidden sm:inline-flex"
                )}
              >
                {page}
              </Button>
            ))}

            {pageNumbers[pageNumbers.length - 1] < totalPages && (
              <>
                {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                  <span aria-hidden="true" className="hidden px-1 text-[var(--text-muted)] sm:inline">...</span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onPageChange(totalPages)}
                  className="hidden min-h-11 min-w-11 px-0 sm:inline-flex"
                >
                  {totalPages}
                </Button>
              </>
            )}

            <Button
              variant="secondary"
              size="sm"
              aria-label="Next page"
              onClick={() => onPageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="min-h-11 min-w-11 px-0"
            >
              <Icon name="chevron_right" className="text-[18px]" />
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}
