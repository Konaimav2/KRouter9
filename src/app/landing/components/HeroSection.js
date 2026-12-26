import Link from "next/link";

export default function HeroSection() {
  return (
    <section aria-labelledby="landing-hero-title" className="border-b border-[var(--border)]">
      <div className="landing-frame landing-band landing-hero">
        <div className="min-w-0">
          <p className="landing-eyebrow">Self-hosted gateway</p>
          <h1 id="landing-hero-title" className="hero-title mt-3">
            One endpoint for all AI providers
          </h1>
          <p className="mt-5 max-w-[var(--layout-reading-max)] text-base leading-6 text-[var(--text-muted)] sm:text-lg sm:leading-[26px]">
            KRouter9 is a self-hosted gateway. Point Claude Code, Codex CLI, Cursor, Cline, or OpenCode at one /v1 endpoint.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/dashboard" className="btn-primary inline-flex">
              Open dashboard
            </Link>
            <Link href="/docs" className="btn-secondary inline-flex">
              Read docs
            </Link>
          </div>
        </div>

        <div className="min-w-0">
          <figure className="landing-hero__frame">
            <img
              src="/landing/route-console.png"
              width={1600}
              height={1000}
              fetchPriority="high"
              alt="KRouter9 Warm Relay dashboard showing provider routing and health"
            />
            <figcaption className="mt-3 px-1 text-xs leading-4 text-[var(--text-muted)]">
              Endpoint route console in the KRouter9 dashboard.
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
