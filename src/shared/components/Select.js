"use client";

import { useId } from "react";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

// Warm Relay select (DESIGN.md section 7): same field geometry as Input, with
// the chevron anchored on the logical end. Native options follow color-scheme
// and the raised surface token.
export default function Select({
  label,
  options = [],
  value,
  onChange,
  placeholder = "Select an option",
  error,
  hint,
  disabled = false,
  required = false,
  className,
  selectClassName,
  id,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = error ? `${selectId}-error` : undefined;
  const hintId = hint && !error ? `${selectId}-hint` : undefined;
  const describedBy = [ariaDescribedBy, errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-[var(--text)]">
          {label}
          {required && <span aria-hidden="true" className="ms-1 text-[var(--danger)]">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={describedBy}
          aria-errormessage={error ? errorId : undefined}
          aria-invalid={error ? "true" : undefined}
          aria-required={required || undefined}
          className={cn(
            "wr-field w-full min-h-11 appearance-none rounded-[var(--radius-control)] bg-[var(--surface)] ps-3 pe-10 py-2.5 text-sm text-[var(--text)]",
            "border transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-50",
            "text-[16px] sm:text-sm",
            "focus:border-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]",
            error ? "wr-field--invalid border-[var(--danger)]" : "border-[var(--border-strong)]",
            selectClassName
          )}
          {...props}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center pe-3 text-[var(--text-muted)]" aria-hidden="true">
          <Icon name="expand_more" className="text-[20px]" />
        </div>
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="flex items-center gap-1 text-xs text-[var(--danger)]"
        >
          <Icon name="error" className="text-[14px]" aria-hidden="true" />
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="text-xs text-[var(--text-muted)]">{hint}</p>
      )}
    </div>
  );
}
