"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/** Switch — ember accent, 44px hit area, visible label. DESIGN.md 7.2. */
export default function Toggle({ checked, onChange, label, disabled, id, className }) {
  return (
    <label htmlFor={id} className={cn("hit-target inline-flex min-h-11 cursor-pointer items-center gap-3", disabled && "cursor-not-allowed opacity-50", className)}>
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange?.(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 rounded-full border border-[var(--border-strong)] transition-colors duration-[var(--duration-fast)]",
            checked ? "bg-[var(--accent)]" : "bg-[var(--surface-muted)]"
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-[var(--surface-raised)] shadow-[var(--shadow-panel)] transition-transform duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
            checked ? "translate-x-[22px] rtl:-translate-x-[22px]" : "translate-x-0.5 rtl:-translate-x-0.5"
          )}
        />
      </span>
      {label ? <span className="text-sm text-[var(--text)]">{label}</span> : null}
    </label>
  );
}

Toggle.propTypes = {
  checked: PropTypes.bool.isRequired,
  onChange: PropTypes.func,
  label: PropTypes.node,
  disabled: PropTypes.bool,
  id: PropTypes.string,
  className: PropTypes.string,
};
