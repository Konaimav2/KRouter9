"use client";

import Icon from "@/shared/components/Icon";
import { useTheme } from "@/shared/hooks/useTheme";
import { cn } from "@/shared/utils/cn";

export default function ThemeToggle({ className, variant = "default" }) {
  const { isDark, toggleTheme } = useTheme();

  const variants = {
    default:
      "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] active:bg-[var(--surface-muted)]",
    card:
      "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] active:bg-[var(--surface-muted)]",
  };

  const label = `Switch to ${isDark ? "light" : "dark"} mode`;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        "wr-icon-btn hit-target inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]",
        variants[variant] || variants.default,
        className
      )}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      data-theme-state={isDark ? "dark" : "light"}
    >
      <Icon name={isDark ? "sun" : "moon"} size={20} />
    </button>
  );
}
