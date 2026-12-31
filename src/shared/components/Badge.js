"use client";

import Icon from "@/shared/components/Icon";
import { cn } from "@/shared/utils/cn";

// Warm Relay status pill (DESIGN.md section 7): dot or icon plus sentence-case
// label, opaque pill background so a hovered or selected row can never stack a
// translucent layer under it, pill radius, compact 8px count badge in mono.
const variants = {
  default: "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]",
  primary: "border-transparent bg-[var(--accent-pill-bg)] text-[var(--accent)]",
  success: "border-transparent bg-[var(--success-pill-bg)] text-[var(--success)]",
  warning: "border-transparent bg-[var(--warning-pill-bg)] text-[var(--warning)]",
  error: "border-transparent bg-[var(--danger-pill-bg)] text-[var(--danger)]",
  info: "border-transparent bg-[var(--info-pill-bg)] text-[var(--info)]",
};

const dots = {
  default: "bg-[var(--text-muted)]",
  primary: "bg-[var(--accent)]",
  success: "bg-[var(--success)]",
  warning: "bg-[var(--warning)]",
  error: "bg-[var(--danger)]",
  info: "bg-[var(--info)]",
};

const countTones = {
  default: "text-[var(--text-muted)]",
  primary: "text-[var(--accent)]",
  success: "text-[var(--success)]",
  warning: "text-[var(--warning)]",
  error: "text-[var(--danger)]",
  info: "text-[var(--info)]",
};

const sizes = {
  sm: "px-2 py-0.5 text-micro",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
};

export default function Badge({
  children,
  variant = "default",
  size = "md",
  dot = false,
  count,
  icon,
  className,
  ...props
}) {
  const tone = variants[variant] ? variant : "default";
  const scale = sizes[size] ? size : "md";
  const hasCount = count !== undefined && count !== null && count !== "";
  return (
    <span
      className={cn(
        "wr-badge inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border font-semibold leading-none",
        `wr-badge--${tone}`,
        variants[tone],
        sizes[scale],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", dots[tone])}
        />
      )}
      {icon && <Icon name={icon} className="shrink-0 text-[14px]" aria-hidden="true" />}
      {children}
      {hasCount ? (
        <span
          className={cn(
            "inline-flex min-h-4 items-center justify-center rounded-[var(--radius-compact)] bg-[var(--surface)] px-1 font-mono text-micro font-medium tabular-nums",
            countTones[tone]
          )}
        >
          {count}
        </span>
      ) : null}
    </span>
  );
}
