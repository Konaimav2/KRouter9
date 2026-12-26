"use client";

import { cn } from "@/shared/utils/cn";
import { formatResetTime } from "./utils";

// Calculate color based on remaining percentage
const getToneClasses = (remainingPercentage) => {
  if (remainingPercentage > 70) {
    return {
      text: "text-[var(--success)]",
      bg: "bg-[var(--success)]",
      pill: "usage-pill usage-pill--success",
    };
  }

  if (remainingPercentage >= 30) {
    return {
      text: "text-[var(--warning)]",
      bg: "bg-[var(--warning)]",
      pill: "usage-pill usage-pill--warning",
    };
  }

  // 0-29% including 0% (out of quota) - show danger
  return {
    text: "text-[var(--danger)]",
    bg: "bg-[var(--danger)]",
    pill: "usage-pill usage-pill--danger",
  };
};

// Format reset time display
const formatResetTimeDisplay = (resetTime) => {
  if (!resetTime) return null;

  try {
    const resetDate = new Date(resetTime);
    const now = new Date();
    const isToday = resetDate.toDateString() === now.toDateString();
    const isTomorrow = resetDate.toDateString() === new Date(now.getTime() + 86400000).toDateString();

    const timeStr = resetDate.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    if (isToday) return `Today, ${timeStr}`;
    if (isTomorrow) return `Tomorrow, ${timeStr}`;

    return resetDate.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return null;
  }
};

export default function QuotaProgressBar({
  percentage = 0,
  label = "",
  used = 0,
  total = 0,
  unlimited = false,
  resetTime = null,
  recurring = true,
}) {
  const colors = getToneClasses(percentage);
  const countdown = formatResetTime(resetTime);
  const resetDisplay = formatResetTimeDisplay(resetTime);

  // recurring defaults true. One-shot packs (e.g. CodeBuddy CN bonus packs)
  // set recurring:false: resetTime is a hard expiry, so word it as "expires".
  const resetWord = recurring ? "Reset" : "Expires";

  // percentage is already remaining percentage (from ProviderLimitCard)
  const remaining = percentage;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center justify-between gap-2 text-sm">
        <span className="min-w-0 break-words font-semibold text-[var(--text)]">
          {label}
        </span>
        <span className={cn("shrink-0 tabular-nums", colors.pill)}>
          {remaining}%
        </span>
      </div>

      {!unlimited && (
        <div
          className="h-2 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--surface-muted)]"
          role="progressbar"
          aria-label={`${label || "Quota"} remaining`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.max(0, Math.min(100, remaining))}
        >
          <div
            className={cn("h-full", colors.bg)}
            style={{ width: `${Math.min(remaining, 100)}%` }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
        <span className="font-mono tabular-nums">
          {used.toLocaleString()} / {unlimited ? "∞" : total.toLocaleString()} requests
        </span>
        {countdown !== "-" && (
          <span className="font-medium text-[var(--text)]">{resetWord} in {countdown}</span>
        )}
      </div>

      {resetDisplay && (
        <div className="text-xs text-[var(--text-muted)]">
          {resetWord} at {resetDisplay}
        </div>
      )}
    </div>
  );
}
