"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

/** Explicit failure title/message + Retry. Never render zero-value data after a failed read. DESIGN.md 7.6. */
export default function LoadFailedState({ title = "Couldn't load this data", message, onRetry, retrying, className }) {
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-4", className)}>
      <div className="flex items-start gap-3">
        <Icon name="error" size={20} className="mt-0.5 shrink-0 text-[var(--danger)]" />
        <div>
          <p className="m-0 text-sm font-semibold text-[var(--danger)]">{title}</p>
          {message ? <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">{message}</p> : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="hit-target inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
        >
          <Icon name="refresh" size={16} />
          {retrying ? "Retrying..." : "Retry"}
        </button>
      ) : null}
    </div>
  );
}

LoadFailedState.propTypes = {
  title: PropTypes.string,
  message: PropTypes.node,
  onRetry: PropTypes.func,
  retrying: PropTypes.bool,
  className: PropTypes.string,
};
