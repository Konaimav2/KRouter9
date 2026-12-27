import Link from "next/link";
import Image from "next/image";
import Icon from "@/shared/components/Icon";

export const metadata = {
  title: "KRouter9 - One endpoint for all your AI providers",
  description: "Route coding-agent and AI traffic through one gateway. Provider connections, combos, usage, and quota in one self-hosted dashboard.",
};

const CAPABILITIES = [
  { title: "Provider connections", text: "Connect OpenAI, Anthropic, and OpenAI/Anthropic-compatible providers once; every client reaches them through one endpoint." },
  { title: "Combos and routing", text: "Build fallback, round robin, or fusion routes across providers so a single outage never stops your agents." },
  { title: "Usage and quota", text: "See requests, tokens, and spend per key and per provider, with live updates and truthful freshness labels." },
  { title: "CLI client setup", text: "Point Claude Code, Codex CLI, Cursor, Cline, or OpenCode at one base URL and key." },
];

const SETUP_STEPS = [
  { title: "Run the gateway", text: "Start KRouter9 on this host or a server you control." },
  { title: "Connect a provider", text: "Add a provider connection from the dashboard with your own credentials." },
  { title: "Point a client at it", text: "Set the base URL and key in your coding agent's settings." },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <a href="#landing-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-[var(--radius-control)] focus:bg-[var(--surface-raised)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-[var(--shadow-modal)]">
        Skip to content
      </a>

      <header className="sticky top-0 z-[var(--z-sticky)] border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex h-16 max-w-[var(--layout-content-max)] items-center justify-between gap-3 px-[var(--page-padding)]">
          <Link href="/landing" className="flex items-center gap-2">
            <Image src="/krouter9.png" alt="" width={32} height={32} className="rounded-[var(--radius-compact)]" />
            <span className="text-sm font-semibold">KRouter9</span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <a href="#capabilities" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">Features</a>
            <a href="#how-it-works" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">How it works</a>
            <Link href="/docs" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">Docs</Link>
            <a href="https://github.com/Konaimav2/KRouter9" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">GitHub</a>
          </nav>
          <Link href="/dashboard" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
            Open dashboard
          </Link>
        </div>
      </header>

      <main id="landing-main">
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto grid max-w-[var(--layout-content-max)] grid-cols-1 items-center gap-10 px-[var(--page-padding)] py-16 lg:grid-cols-2 lg:py-24">
            <div className="min-w-0">
              <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Self-hosted AI gateway</p>
              <h1 className="text-display mt-3">One endpoint for every AI provider.</h1>
              <p className="mt-4 max-w-[46rem] text-base leading-7 text-[var(--text-muted)]">
                Route coding-agent and AI traffic through a single OpenAI and Anthropic-compatible endpoint, with provider connections, routing combos, usage, and quota in one dashboard.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href="/dashboard" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
                  Open dashboard
                </Link>
                <Link href="/docs" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)]">
                  Read docs
                </Link>
              </div>
            </div>
            <div className="relative w-full overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] shadow-[var(--shadow-panel)]">
              <Image
                src="/landing/route-console.png"
                alt="KRouter9 dashboard showing connected providers and routing status"
                width={1600}
                height={1000}
                className="h-auto w-full"
                fetchPriority="high"
                priority
              />
            </div>
          </div>
        </section>

        <section id="capabilities" aria-labelledby="capabilities-title" className="border-b border-[var(--border)] bg-[var(--surface-muted)]">
          <div className="mx-auto max-w-[var(--layout-content-max)] px-[var(--page-padding)] py-16">
            <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Capabilities</p>
            <h2 id="capabilities-title" className="text-3xl mt-2 font-semibold tracking-[-0.02em]">What the gateway does</h2>
            <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
              {CAPABILITIES.map((item, index) => (
                <li key={item.title} className="flex gap-4 border-b border-[var(--border)] pb-6">
                  <span className="data-text shrink-0 text-2xl font-semibold text-[var(--accent)]">{String(index + 1).padStart(2, "0")}</span>
                  <div>
                    <h3 className="m-0 text-lg font-semibold text-[var(--text)]">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="routing-title" className="border-b border-[var(--border)]">
          <div className="mx-auto grid max-w-[var(--layout-content-max)] grid-cols-1 gap-8 px-[var(--page-padding)] py-16 lg:grid-cols-[2fr_3fr]">
            <div>
              <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Routing model</p>
              <h2 id="routing-title" className="text-3xl mt-2 font-semibold tracking-[-0.02em]">Three ways to route a combo</h2>
              <p className="mt-3 text-sm leading-6 text-[var(--text-muted)]">
                A combo chains multiple providers behind one request model. Choose the strategy that fits the risk you are covering.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="panel p-4">
                <Icon name="link" size={22} className="text-[var(--accent)]" />
                <h3 className="mt-2 text-sm font-semibold text-[var(--text)]">Fallback</h3>
                <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">Try the next provider in order when one fails or hits a limit.</p>
              </div>
              <div className="panel p-4">
                <Icon name="sync_alt" size={22} className="text-[var(--accent)]" />
                <h3 className="mt-2 text-sm font-semibold text-[var(--text)]">Round robin</h3>
                <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">Spread requests evenly across the combo&apos;s providers.</p>
              </div>
              <div className="panel p-4">
                <Icon name="hub" size={22} className="text-[var(--accent)]" />
                <h3 className="mt-2 text-sm font-semibold text-[var(--text)]">Fusion</h3>
                <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">Combine results from multiple providers into one response.</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="quickstart-title" className="border-b border-[var(--border)] bg-[var(--surface-muted)]">
          <div className="mx-auto max-w-[var(--layout-content-max)] px-[var(--page-padding)] py-16">
            <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Quickstart</p>
            <h2 id="quickstart-title" className="text-3xl mt-2 font-semibold tracking-[-0.02em]">Three real steps</h2>
            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[2fr_3fr]">
              <ol className="m-0 flex list-none flex-col gap-4 p-0">
                {SETUP_STEPS.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span className="data-text flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-pill-bg)] text-xs font-semibold text-[var(--accent)]">{index + 1}</span>
                    <div>
                      <h3 className="m-0 text-sm font-semibold text-[var(--text)]">{step.title}</h3>
                      <p className="mt-0.5 text-xs leading-5 text-[var(--text-muted)]">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="code-surface rounded-[var(--radius-control)] border border-[var(--border)] p-4">
                <pre className="data-text m-0 overflow-x-auto text-xs leading-6 text-[var(--code-fg)]"><code>npx krouter9</code></pre>
              </div>
            </div>
          </div>
        </section>

        <section id="open-dashboard" aria-labelledby="closing-cta-title" className="border-b border-[var(--border)]">
          <div className="mx-auto flex max-w-[var(--layout-content-max)] flex-col items-start justify-between gap-6 px-[var(--page-padding)] py-16 lg:flex-row lg:items-center">
            <div className="min-w-0">
              <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Start here</p>
              <h2 id="closing-cta-title" className="text-3xl mt-2 font-semibold tracking-[-0.02em]">Point your coding agents at one gateway.</h2>
              <p className="mt-2 max-w-[40rem] text-sm leading-6 text-[var(--text-muted)]">Run KRouter9 locally, add your provider connections, and set one base URL in every client.</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <Link href="/dashboard" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
                Open dashboard
              </Link>
              <Link href="/docs" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)]">
                Read docs
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-[var(--layout-content-max)] flex-wrap items-center justify-between gap-4 px-[var(--page-padding)] py-8">
          <p className="m-0 text-xs text-[var(--text-subtle)]">KRouter9. Self-hosted.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <Link href="/docs" className="text-[var(--text-muted)] hover:text-[var(--text)]">Docs</Link>
            <Link href="/login" className="text-[var(--text-muted)] hover:text-[var(--text)]">Login</Link>
            <a href="https://github.com/Konaimav2/KRouter9" className="text-[var(--text-muted)] hover:text-[var(--text)]">GitHub</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
