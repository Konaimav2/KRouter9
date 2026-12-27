"use client";

import PropTypes from "prop-types";
import { useState } from "react";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

/** 44px hit target, aria-label names what is copied, "Copied" for 1600ms. DESIGN.md 7.4. */
export default function CopyButton({ value, label = "Copy", copiedLabel = "Copied", ariaLabel, className, iconOnly = false }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(String(value ?? ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable; nothing else to fall back to safely.
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={ariaLabel || (iconOnly ? label : undefined)}
      className={cn(
        "hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] text-sm font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
        iconOnly ? "size-11 justify-center" : "px-3",
        className
      )}
    >
      <Icon name={copied ? "check" : "content_copy"} size={16} className={copied ? "text-[var(--success)]" : undefined} />
      {!iconOnly ? <span aria-live="polite">{copied ? copiedLabel : label}</span> : null}
      {iconOnly && copied ? <span className="sr-only" aria-live="polite">Copied to clipboard</span> : null}
    </button>
  );
}

CopyButton.propTypes = {
  value: PropTypes.any,
  label: PropTypes.string,
  copiedLabel: PropTypes.string,
  ariaLabel: PropTypes.string,
  className: PropTypes.string,
  iconOnly: PropTypes.bool,
};
