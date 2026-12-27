"use client";

import PropTypes from "prop-types";
import { forwardRef } from "react";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

const VARIANT_CLASSES = {
  primary:
    "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] active:translate-y-px border border-transparent",
  secondary:
    "bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--text-muted)] border border-transparent hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
  danger:
    "bg-[var(--danger-fill)] text-[var(--on-danger)] border border-transparent hover:bg-[var(--danger-fill-hover)] active:bg-[var(--danger-fill-active)]",
  "danger-ghost":
    "bg-transparent text-[var(--danger)] border border-transparent hover:bg-[var(--danger-wash)]",
};

const SIZE_CLASSES = {
  sm: "h-9 px-3 text-xs gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-sm gap-2",
};

/** Button — see DESIGN.md 7.1. 40px visual height, 44px effective hit area via padding. */
const Button = forwardRef(function Button(
  { variant = "primary", size = "md", icon, iconTrailing, fullWidth, disabled, className, children, type = "button", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      className={cn(
        "hit-target inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && "w-full",
        className
      )}
      {...rest}
    >
      {icon ? <Icon name={icon} size={18} aria-hidden="true" /> : null}
      {children ? <span className="min-w-0 truncate">{children}</span> : null}
      {iconTrailing ? <Icon name={iconTrailing} size={18} aria-hidden="true" /> : null}
    </button>
  );
});

Button.propTypes = {
  variant: PropTypes.oneOf(["primary", "secondary", "ghost", "danger", "danger-ghost"]),
  size: PropTypes.oneOf(["sm", "md", "lg"]),
  icon: PropTypes.string,
  iconTrailing: PropTypes.string,
  fullWidth: PropTypes.bool,
  disabled: PropTypes.bool,
  className: PropTypes.string,
  children: PropTypes.node,
  type: PropTypes.string,
};

export default Button;
