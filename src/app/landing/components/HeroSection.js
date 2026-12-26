import Link from "next/link";

const CLIENTS = ["Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode"];

export default function HeroSection() {
  return (
    <section aria-labelledby="landing-hero-title" className="border-b border-[var(--border)]">
      <div className="landing-frame landing-band landing-hero">
        <div className="landing-hero__copy min-w-0">
          <p className="landing-hero__eyebrow">
            <span aria-hidden="true" className="landing-hero__dot" />
            <span className="landing-eyebrow">Self-hosted gateway</span>
          </p>
          <h1 id="landing-hero-title" className="hero-title text-display mt-4">
            One endpoint, any provider
          </h1>
          <p className="landing-hero__lead">
            KRouter9 is a self-hosted gateway. Point your coding agents at one /v1 endpoint.
          </p>
          <div className="landing-hero__actions">
            <Link href="/dashboard" className="btn-primary inline-flex">
              Open dashboard
            </Link>
            <Link href="/docs" className="btn-secondary inline-flex">
              Read docs
            </Link>
          </div>
          <div className="landing-hero__clients">
            <p className="landing-eyebrow">Clients</p>
            <ul className="landing-hero__client-list">
              {CLIENTS.map((client) => (
                <li key={client}>{client}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="landing-hero__visual min-w-0">
          <figure className="landing-hero__figure">
            <div className="landing-hero__frame">
              <img
                src="/landing/route-console.png"
                width={1600}
                height={1000}
                fetchPriority="high"
                alt="KRouter9 Warm Relay dashboard showing the endpoint route console"
              />
            </div>
            <figcaption className="landing-hero__caption">
              <span className="landing-hero__caption-index">Fig. 01</span>
              <span>Endpoint route console from the running dashboard.</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
