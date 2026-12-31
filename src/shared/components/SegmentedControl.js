"use client";

import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

// Warm Relay segmented control (DESIGN.md section 7): 10px radius inside a
// --surface-muted track; the active option uses the raised surface, accent
// text and a subtle shadow. Every size keeps a 44px touch minimum.
export default function SegmentedControl({
  options = [],
  value,
  onChange,
  size = "md",
  className,
}) {
  const sizes = {
    // Every size keeps a 44px touch target; sm/md differ in type size only.
    sm: "min-h-11 px-3 text-xs",
    md: "min-h-11 px-4 text-sm",
    lg: "min-h-12 px-5 text-base",
  };

  return (
    <div
      className={cn(
        "wr-segmented inline-flex items-center gap-1 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-1",
        className
      )}
    >
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          disabled={option.disabled || undefined}
          onClick={() => onChange?.(option.value)}
          className={cn(
            "wr-segmented__option inline-flex shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-transparent font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50",
            sizes[size] || sizes.md,
            value === option.value
              ? "bg-[var(--surface-raised)] text-[var(--accent)] shadow-[var(--shadow-panel)]"
              : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          )}
        >
          {option.icon && (
            <Icon name={option.icon} size={16} className="me-1.5 shrink-0" aria-hidden="true" />
          )}
          {option.label}
        </button>
      ))}
    </div>
  );
}
