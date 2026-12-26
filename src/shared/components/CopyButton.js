"use client";

import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

// Copy action (DESIGN.md section 7): 44px hit target, Geist sm medium label,
// aria-label names what is copied, label switches to "Copied" for 1600ms and an
// aria-live="polite" region announces "Copied to clipboard". A two-layer grid
// keeps the button width stable across the label swap (no layout shift).
export default function CopyButton({ text, label = "Copy", description, className, ...props }) {
  const { copied, copy } = useCopyToClipboard();
  const isCopied = copied === "copy-button";
  const visibleLabel = isCopied ? "Copied" : label;
  const target = description ? `${label} ${description}` : label;

  return (
    <button
      {...props}
      type="button"
      className={cn(
        "copy-button wr-btn wr-btn--secondary hit-target inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-sans text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
        className
      )}
      aria-label={isCopied ? `${target}, copied` : target}
      onClick={() => copy(text, "copy-button")}
    >
      <Icon name={isCopied ? "check" : "copy"} className="shrink-0 text-[18px]" aria-hidden="true" />
      <span className="copy-button__label inline-grid">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
          {label}
        </span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
          Copied
        </span>
        <span className="col-start-1 row-start-1 whitespace-nowrap">{visibleLabel}</span>
      </span>
      <span className="sr-only" aria-live="polite">
        {isCopied ? "Copied to clipboard" : ""}
      </span>
    </button>
  );
}
