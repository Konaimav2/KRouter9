"use client";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

// Warm Relay button (DESIGN.md section 7). The wr-btn primitive classes carry
// the shared geometry and state tokens; utility classes keep per-variant fills
// explicit so call sites can still append overrides.
const base =
  "wr-btn inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border font-semibold transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50";

const variants = {
  primary:
    "wr-btn--primary border-transparent bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] enabled:active:translate-y-px",
  secondary:
    "wr-btn--secondary border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  outline:
    "wr-btn--outline border-[var(--border-strong)] bg-transparent text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  ghost:
    "wr-btn--ghost border-transparent bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)] active:bg-[var(--surface-hover)]",
  danger:
    "wr-btn--danger border-transparent bg-[var(--danger-fill)] text-[var(--on-danger)] hover:bg-[var(--danger-fill-hover)] active:bg-[var(--danger-fill-active)] enabled:active:translate-y-px",
  success:
    "wr-btn--success border-transparent bg-[var(--success)] text-[var(--on-accent)] hover:bg-[var(--success)] active:bg-[var(--success)]",
};

const sizes={sm:"wr-btn--sm min-h-11 px-3 text-xs",md:"wr-btn--md min-h-11 px-4 text-sm",lg:"wr-btn--lg min-h-12 px-5 text-sm"};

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
  type = "button",
  ...props
}) {
  const tone = variants[variant] ? variant : "primary";
  const scale = sizes[size] ? size : "md";
  return (
    <button
      type={type}
      className={cn(
        base,
        variants[tone],
        sizes[scale],
        fullWidth && "wr-btn--full w-full",
        className
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-variant={tone}
      {...props}
    >
      {loading ? (
        <>
          <Icon
            name="progress_activity"
            className="text-[18px] motion-safe:animate-spin motion-reduce:hidden"
            aria-hidden="true"
          />
          {children ? <span className="motion-reduce:hidden">{children}</span> : null}
          <span className="hidden motion-reduce:inline">Loading</span>
          <span className="sr-only motion-reduce:hidden">Loading</span>
        </>
      ) : (
        <>
          {icon ? <Icon name={icon} className="text-[18px]" aria-hidden="true" /> : null}
          {children}
        </>
      )}
      {iconRight && !loading ? <Icon name={iconRight} className="text-[18px]" aria-hidden="true" /> : null}
    </button>
  );
}
