"use client";

import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

export default function CopyButton({ text, label = "Copy", className, ...props }) {
  const { copied, copy } = useCopyToClipboard();
  const isCopied = copied === "copy-button";
  const visibleLabel = isCopied ? "Copied" : label;

  return (
    <button
      {...props}
      type="button"
      className={cn(
        "copy-button hit-target inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-sans text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
        className
      )}
      aria-label={isCopied ? `${label}, copied` : label}
      onClick={() => copy(text, "copy-button")}
    >
      <Icon name={isCopied ? "check" : "copy"} className="shrink-0 text-[18px]" />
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
