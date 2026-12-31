"use client";

import { useId } from "react";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

// Warm Relay text field (DESIGN.md section 7): label above, helper below,
// error below in danger text. 44px touch height, 10px radius, strong border on
// plain surfaces, accent border plus solid 2px focus outline on focus.
export default function Input({
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  error,
  hint,
  icon,
  disabled = false,
  required = false,
  className,
  inputClassName,
  button,
  id,
  "aria-describedby": ariaDescribedBy,
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = hint && !error ? `${inputId}-hint` : undefined;
  const describedBy = [ariaDescribedBy, errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-[var(--text)]">
          {label}
          {required && <span aria-hidden="true" className="ms-1 text-[var(--danger)]">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-[var(--text-muted)]" aria-hidden="true">
            <Icon name={icon} className="text-[20px]" />
          </div>
        )}
        <input
          id={inputId}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-describedby={describedBy}
          aria-errormessage={error ? errorId : undefined}
          aria-invalid={error ? "true" : undefined}
          aria-required={required || undefined}
          className={cn(
            "wr-field w-full min-h-11 rounded-[var(--radius-control)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]",
            "border placeholder:text-[var(--input-placeholder)]",
            "transition-colors duration-[var(--duration-fast)] disabled:cursor-not-allowed disabled:opacity-50",
            // iOS zoom fix
            "text-[16px] sm:text-sm",
            "focus:border-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]",
            error ? "wr-field--invalid border-[var(--danger)]" : "border-[var(--border-strong)]",
            icon && "ps-10",
            inputClassName
          )}
          {...props}
        />
        {button}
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
