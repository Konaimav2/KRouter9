import Link from "next/link";
import RouteLedger from "./RouteLedger";

export default function HeroSection() {
  return (
    <section className="border-b border-[var(--color-border)]">
      <div className="mx-auto grid max-w-[var(--layout-content-max)] gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-12 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--color-text)] sm:text-3xl">One endpoint for all AI providers</h1>
          <p className="mt-4 max-w-[var(--layout-reading-max)] text-base leading-7 text-[var(--color-text-muted)]">
            KRouter9 is a self-hosted AI gateway. Point Claude Code, Codex CLI, Cursor, Cline, or OpenCode at one /v1 endpoint and route requests across 40+ providers from a single local dashboard.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)]"
            >
              Open dashboard
            </Link>
            <Link
              href="/docs"
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-hover)]"
            >
              Read docs
            </Link>
          </div>
        </div>
        <div className="min-w-0">
          <RouteLedger />
        </div>
      </div>
    </section>
  );
}
