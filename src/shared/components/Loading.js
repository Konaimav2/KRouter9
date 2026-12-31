"use client";

import Icon from "@/shared/components/Icon";
import { cn } from "@/shared/utils/cn";

// Spinner loading: animation is CSS-driven and disabled under reduced motion.
export function Spinner({ size = "md", className }) {
  const sizes = {
    sm: "size-4",
    md: "size-6",
    lg: "size-8",
    xl: "size-12",
  };

  return (
    <Icon
      name="progress_activity"
      role="img"
      aria-label="Loading"
      className={cn("wr-spinner text-[var(--accent)]", sizes[size], className)}
    />
  );
}

// Full page loading
export function PageLoading({ message = "Loading..." }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className="fixed inset-0 z-[var(--z-modal)] flex flex-col items-center justify-center gap-4 bg-[var(--bg)] p-6 text-center"
    >
      <Spinner size="xl" />
      <p className="text-sm text-[var(--text-muted)]">{message}</p>
    </div>
  );
}

// Skeleton loading: static blocks, optional single fade-in, never pulsing.
export function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn("wr-skeleton rounded-[var(--radius-compact)] bg-[var(--surface-muted)]", className)}
      {...props}
    />
  );
}

// Card skeleton
export function CardSkeleton({ className }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        "wr-skeleton rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-panel)]",
        className
      )}
    >
      <span className="sr-only">Loading</span>
      <div className="mb-4 flex items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="size-10" />
      </div>
      <Skeleton className="mb-2 h-8 w-16" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

export default function Loading({ type = "spinner", ...props }) {
  switch (type) {
    case "page":
      return <PageLoading {...props} />;
    case "skeleton":
      return <Skeleton {...props} />;
    case "card":
      return <CardSkeleton {...props} />;
    default:
      return <Spinner {...props} />;
  }
}
