"use client";

import PropTypes from "prop-types";
import { forwardRef, useId } from "react";
import { cn } from "@/shared/utils/cn";

const FIELD_CLASS =
  "min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none transition-colors duration-[var(--duration-fast)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50";

/** Input — label above, helper below, error below in danger text. DESIGN.md 7.2. */
const Input = forwardRef(function Input(
  { label, helper, error, id, className, wrapperClassName, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className={cn("flex flex-col gap-1.5", wrapperClassName)}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-[var(--text-muted)]">
          {label}
        </label>
      ) : null}
      <input ref={ref} id={fieldId} className={cn(FIELD_CLASS, "h-11", className)} {...rest} />
      {error ? (
        <p className="text-xs text-[var(--danger)]">{error}</p>
      ) : helper ? (
        <p className="text-xs text-[var(--text-muted)]">{helper}</p>
      ) : null}
    </div>
  );
});

Input.propTypes = {
  label: PropTypes.node,
  helper: PropTypes.node,
  error: PropTypes.node,
  id: PropTypes.string,
  className: PropTypes.string,
  wrapperClassName: PropTypes.string,
};

export const Textarea = forwardRef(function Textarea(
  { label, helper, error, id, className, wrapperClassName, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className={cn("flex flex-col gap-1.5", wrapperClassName)}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-[var(--text-muted)]">
          {label}
        </label>
      ) : null}
      <textarea ref={ref} id={fieldId} className={cn(FIELD_CLASS, "min-h-[96px] resize-y py-2.5", className)} {...rest} />
      {error ? (
        <p className="text-xs text-[var(--danger)]">{error}</p>
      ) : helper ? (
        <p className="text-xs text-[var(--text-muted)]">{helper}</p>
      ) : null}
    </div>
  );
});

export default Input;
