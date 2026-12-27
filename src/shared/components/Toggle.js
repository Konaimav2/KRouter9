"use client";

import { cn } from "@/shared/utils/cn";

export default function Toggle({
  checked = false,
  onChange,
  label,
  description,
  disabled = false,
  size = "md",
  className,
  ariaLabel,
  title,
}) {
  const sizes = {
    sm: { track: "w-8 h-4", thumb: "size-3", translate: "translate-x-4 rtl:-translate-x-4" },
    md: { track: "w-11 h-6", thumb: "size-5", translate: "translate-x-5 rtl:-translate-x-5" },
    lg: { track: "w-14 h-7", thumb: "size-6", translate: "translate-x-7 rtl:-translate-x-7" },
  };

  const handleClick = () => {
    if (!disabled && onChange) onChange(!checked);
  };

  return (
    <div
      className={cn(
        "wr-toggle flex items-center gap-3",
        disabled && "opacity-50 cursor-not-allowed",
        className
      )}
    >
      {/* The switch button is the 44x44 hit box; the track inside keeps its visual size. */}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || label || title || "Toggle"}
        title={title}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "wr-toggle__button group/toggle relative -my-2.5 inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]",
          disabled && "cursor-not-allowed"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "wr-toggle__track relative inline-flex shrink-0 rounded-full border",
            "transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
            checked
              ? "border-[var(--accent)] bg-[var(--accent)]"
              : "border-[var(--border-strong)] bg-[var(--surface-muted)]",
            sizes[size].track
          )}
        >
          <span
            className={cn(
              "wr-toggle__thumb pointer-events-none inline-block mt-0.5 rounded-full",
              "transform transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
              checked ? "bg-[var(--on-accent)]" : "bg-[var(--text-muted)]",
              checked ? sizes[size].translate : "translate-x-0.5 rtl:-translate-x-0.5",
              sizes[size].thumb
            )}
          />
        </span>
      </button>
      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <span className="text-sm font-medium text-[var(--text)]">{label}</span>
          )}
          {description && (
            <span className="text-xs text-[var(--text-muted)]">{description}</span>
          )}
        </div>
      )}
    </div>
  );
}
