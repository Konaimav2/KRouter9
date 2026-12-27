import Link from "next/link";
import Icon from "@/shared/components/Icon";

/** Centered warm panel, 404 message, Dashboard link. DESIGN.md 9.2. */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4">
      <div className="panel w-full max-w-sm p-8 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--accent)]">
          <Icon name="explore_off" size={28} />
        </div>
        <h1 className="page-title">Not found</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
          This page does not exist or has moved.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
        >
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
