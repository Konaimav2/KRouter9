"use client";

import { CircleHelp } from "lucide-react";

/** Inline tooltip with hover and keyboard focus support */
export default function Tooltip({ text }) {
  return (
    <span className="group relative inline-flex items-center">
      <CircleHelp size={14} className="cursor-help text-[var(--text-muted)]" aria-hidden="true" />
      <span role="tooltip" className="pointer-events-none absolute start-5 top-1/2 z-[var(--z-tooltip)] w-64 -translate-y-1/2 rounded-[var(--radius-compact)] border border-[var(--tooltip-border)] bg-[var(--tooltip-bg)] px-2.5 py-1.5 text-xs text-[var(--tooltip-fg)] opacity-0 shadow-[var(--shadow-menu)] transition-opacity duration-[var(--duration-considered)] group-hover:opacity-100 group-focus-within:opacity-100">
        {text}
      </span>
    </span>
  );
}
