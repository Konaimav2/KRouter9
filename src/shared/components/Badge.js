"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

const TONE_CLASSES = {
  neutral: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
  success: "bg-[var(--success-pill-bg)] text-[var(--success)]",
  warning: "bg-[var(--warning-pill-bg)] text-[var(--warning)]",
  danger: "bg-[var(--danger-pill-bg)] text-[var(--danger)]",
  info: "bg-[var(--info-pill-bg)] text-[var(--info)]",
  accent: "bg-[var(--accent-pill-bg)] text-[var(--accent)]",
};

const DOT_CLASSES = {
  neutral: "bg-[var(--border-strong)]",
  success: "bg-[var(--success)]",
  warning: "bg-[var(--warning)]",
  danger: "bg-[var(--danger)]",
  info: "bg-[var(--info)]",
  accent: "bg-[var(--accent)]",
};

/** StatusPill / count badge — see DESIGN.md 7.3 and 8 anatomy. Never color-only. */
export default function Badge({ tone = "neutral", icon, dot = false, compact = false, className, children, ...rest }) {
  return (
    <span
      className={cn(
        "data-text inline-flex items-center gap-1.5 text-xs font-medium",
        compact ? "rounded-[var(--radius-compact)] px-1.5 py-0.5" : "rounded-[var(--radius-pill)] px-2.5 py-1",
        TONE_CLASSES[tone],
        className
      )}
      {...rest}
    >
      {dot ? <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASSES[tone])} /> : null}
      {icon ? <Icon name={icon} size={14} aria-hidden="true" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

Badge.propTypes = {
  tone: PropTypes.oneOf(["neutral", "success", "warning", "danger", "info", "accent"]),
  icon: PropTypes.string,
  dot: PropTypes.bool,
  compact: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node,
};
