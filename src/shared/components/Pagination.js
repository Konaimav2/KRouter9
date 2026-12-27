"use client";

import PropTypes from "prop-types";
import Icon from "./Icon";

/** 44px controls, current page/total, disabled boundaries. DESIGN.md 7.5. */
export default function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3">
      <button
        type="button"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        className="hit-target grid size-11 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
      >
        <Icon name="chevron_left" className="rtl:-scale-x-100" />
      </button>
      <span className="data-text text-xs text-[var(--text-muted)]">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Next page"
        className="hit-target grid size-11 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
      >
        <Icon name="chevron_right" className="rtl:-scale-x-100" />
      </button>
    </nav>
  );
}

Pagination.propTypes = {
  page: PropTypes.number.isRequired,
  totalPages: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
};
