"use client";

import Link from "next/link";
import { Icon, cn } from "@/shared/components";

const VARIANTS = {
  primary:
    "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] border border-transparent",
  secondary:
    "bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]",
  ghost:
    "bg-transparent text-[var(--text-muted)] border border-transparent hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
};

/** Link styled like the Button primitive so navigation actions stay semantic anchors. */
export default function LinkButton({
  href,
  variant = "secondary",
  size = "md",
  icon,
  iconTrailing,
  fullWidth = false,
  className,
  children,
  ...rest
}) {
  const sizeClass = size === "sm" ? "px-3 text-xs gap-1.5" : "px-4 text-sm gap-2";
  return (
    <Link
      href={href}
      className={cn(
        "hit-target inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] font-medium transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        VARIANTS[variant] || VARIANTS.secondary,
        sizeClass,
        fullWidth && "w-full",
        className
      )}
      {...rest}
    >
      {icon ? <Icon name={icon} size={18} aria-hidden="true" /> : null}
      <span className="min-w-0 truncate">{children}</span>
      {iconTrailing ? <Icon name={iconTrailing} size={18} aria-hidden="true" /> : null}
    </Link>
  );
}
