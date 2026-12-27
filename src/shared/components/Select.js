"use client";

import PropTypes from "prop-types";
import { forwardRef, useId } from "react";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

/** Native select, Warm Relay field tokens. DESIGN.md 7.2. */
const Select = forwardRef(function Select({ label, helper, error, id, className, wrapperClassName, children, ...rest }, ref) {
  const autoId = useId();
  const fieldId = id || autoId;
  return (
    <div className={cn("flex flex-col gap-1.5", wrapperClassName)}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-[var(--text-muted)]">
          {label}
        </label>
      ) : null}
      <div className="relative">
        <select
          ref={ref}
          id={fieldId}
          className={cn(
            "h-11 w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 pe-9 text-sm text-[var(--text)] outline-none transition-colors duration-[var(--duration-fast)] focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          {...rest}
        >
          {children}
        </select>
        <Icon name="expand_more" size={18} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
      </div>
      {error ? (
        <p className="text-xs text-[var(--danger)]">{error}</p>
      ) : helper ? (
        <p className="text-xs text-[var(--text-muted)]">{helper}</p>
      ) : null}
    </div>
  );
});

Select.propTypes = {
  label: PropTypes.node,
  helper: PropTypes.node,
  error: PropTypes.node,
  id: PropTypes.string,
  className: PropTypes.string,
  wrapperClassName: PropTypes.string,
  children: PropTypes.node,
};

export default Select;
