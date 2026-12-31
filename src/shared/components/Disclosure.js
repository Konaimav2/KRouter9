"use client";

import { useId, useState } from "react";
import Icon from "./Icon";
import Badge from "./Badge";
import { cn } from "@/shared/utils/cn";

export default function Disclosure({
  summary,
  defaultOpen = false,
  children,
  count,
  errorCount = 0,
  disabledCount = 0,
  className,
  id,
  ...props
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const reactId = useId();
  const baseId = id || `disclosure-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const buttonId = `${baseId}-summary`;
  const panelId = `${baseId}-panel`;
  const hasTotal = count !== undefined && count !== null && count !== "";
  const hasErrors = Number(errorCount) > 0;
  const hasDisabled = Number(disabledCount) > 0;

  return (
    <div
      className={cn(
        "disclosure wr-disclosure overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]",
        className
      )}
      {...props}
    >
      <button
        id={buttonId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="disclosure__summary flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-[var(--radius-surface)] border-0 bg-transparent px-4 py-2 text-start text-[var(--text)]"
      >
        <span className="disclosure__title min-w-0 flex-1 basis-40 text-sm font-semibold text-[var(--text)]">
          {summary}
        </span>
        <span className="disclosure__meta flex shrink-0 flex-wrap items-center gap-2">
          {hasTotal ? (
            <Badge variant="default" size="sm">
              {count}
            </Badge>
          ) : null}
          {hasErrors ? (
            <Badge variant="error" size="sm" dot>
              {errorCount} {Number(errorCount) === 1 ? "error" : "errors"}
            </Badge>
          ) : null}
          {hasDisabled ? (
            <Badge variant="default" size="sm" dot>
              {disabledCount} disabled
            </Badge>
          ) : null}
          <Icon
            name="chevron_down"
            className={cn(
              "disclosure__chevron shrink-0 text-[20px] text-[var(--text-muted)] transition-transform duration-[var(--duration-fast)]",
              open && "rotate-180"
            )}
          />
        </span>
      </button>
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className="disclosure__panel border-t border-[var(--border-subtle)] p-4"
      >
        {children}
      </div>
    </div>
  );
}
