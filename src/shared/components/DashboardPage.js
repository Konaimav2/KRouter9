"use client";

import { cn } from "@/shared/utils/cn";

/**
 * Standard content wrapper most dashboard routes use directly under
 * DashboardLayout's unpadded <main>: centers at --layout-dashboard-max and
 * applies the fluid page-padding token. Full-bleed routes (Playground) skip
 * this and build their own layout instead.
 */
export default function DashboardPage({ className, children }) {
  return (
    <div className={cn("mx-auto w-full max-w-[var(--layout-dashboard-max)] flex-1 px-[var(--page-padding)] py-6", className)}>
      {children}
    </div>
  );
}
