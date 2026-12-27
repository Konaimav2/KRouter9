"use client";

import { Icon, cn } from "@/shared/components";

const TONES = {
  error: {
    wrap: "border-[var(--danger)] bg-[var(--danger-wash)]",
    icon: "text-[var(--danger)]",
    iconName: "error",
  },
  warning: {
    wrap: "border-[var(--warning)] bg-[var(--warning-wash)]",
    icon: "text-[var(--warning)]",
    iconName: "warning",
  },
  success: {
    wrap: "border-[var(--success)] bg-[var(--success-wash)]",
    icon: "text-[var(--success)]",
    iconName: "check_circle",
  },
  info: {
    wrap: "border-[var(--info)] bg-[var(--info-wash)]",
    icon: "text-[var(--info)]",
    iconName: "info",
  },
};

/** Inline status strip for action outcomes (outside modals; never a toast-only channel). */
export default function StatusAlert({ tone = "info", children, onDismiss, className }) {
  const style = TONES[tone] || TONES.info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex min-w-0 items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-sm text-[var(--text)]",
        style.wrap,
        className
      )}
    >
      <Icon name={style.iconName} size={18} className={cn("mt-0.5 shrink-0", style.icon)} />
      <div className="min-w-0 flex-1 break-words leading-5">{children}</div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="hit-target -me-1 grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Icon name="close" size={16} />
        </button>
      ) : null}
    </div>
  );
}
