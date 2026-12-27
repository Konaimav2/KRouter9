"use client";

import Link from "next/link";
import Icon from "@/shared/components/Icon";

/** Full-page Warm Relay error panel for dashboard shell/layout crashes. DESIGN.md 9.2. */
export default function DashboardError({ error, reset }) {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center p-4">
      <div className="panel w-full max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--danger)]">
          <Icon name="error" size={28} />
        </div>
        <h1 className="page-title">This section could not render.</h1>
        {error?.digest ? <p className="data-text mt-2 text-micro text-[var(--text-subtle)]">Ref: {error.digest}</p> : null}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            Retry
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
