"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/** Static skeleton block, no pulsing loop. DESIGN.md 7.6. */
export function Skeleton({ className }) {
  return <div className={cn("rounded-[var(--radius-compact)] bg-[var(--surface-muted)]", className)} aria-hidden="true" />;
}
Skeleton.propTypes = { className: PropTypes.string };

/** Wrapper with role=status/aria-busy and visually hidden label. */
export default function Loading({ label = "Loading", rows = 3, className }) {
  return (
    <div role="status" aria-busy="true" className={cn("space-y-2", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-11 w-full" />
      ))}
    </div>
  );
}

Loading.propTypes = {
  label: PropTypes.string,
  rows: PropTypes.number,
  className: PropTypes.string,
};
