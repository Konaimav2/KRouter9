"use client";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

const base =
  "wr-btn inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border font-semibold transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50";

const variants = {
  primary:
    "border-transparent bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] enabled:active:translate-y-px",
  secondary:
    "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  outline:
    "border-[var(--border-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  ghost:
    "border-transparent bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)] active:bg-[var(--surface-hover)]",
  danger:
    "border-transparent bg-[var(--danger-fill)] text-[var(--on-danger)] hover:bg-[var(--danger-fill-hover)] active:bg-[var(--danger-fill-active)]",
  success:
    "border-transparent bg-[var(--success)] text-[var(--on-accent)] hover:bg-[var(--success)] active:bg-[var(--success)]",
};

const sizes={sm:"min-h-11 px-3 text-xs",md:"min-h-11 px-4 text-sm",lg:"min-h-12 px-5 text-sm"};

export default function Button({
  children,
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  disabled = false,
  loading = false,
  fullWidth = false,
  className,
  ...props
}) {
  return (
    <button
      className={cn(
        base,
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        fullWidth && "w-full",
        className
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          <Icon
            name="progress_activity"
            className="text-[18px] motion-safe:animate-spin motion-reduce:hidden"
          />
          {children ? <span className="motion-reduce:hidden">{children}</span> : null}
          <span className="hidden motion-reduce:inline">Loading</span>
          <span className="sr-only motion-reduce:hidden">Loading</span>
        </>
      ) : (
        <>
          {icon ? <Icon name={icon} className="text-[18px]" /> : null}
          {children}
        </>
      )}
      {iconRight && !loading ? <Icon name={iconRight} className="text-[18px]" /> : null}
    </button>
  );
}
