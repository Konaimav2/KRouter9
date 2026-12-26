const CAPABILITIES = [
  {
    number: "01",
    title: "Unified endpoint",
    description: "One /v1 endpoint for chat, responses, messages, embeddings, and media requests across the configured providers.",
  },
  {
    number: "02",
    title: "Ordered fallback routes",
    description: "Define an ordered combo for a model id. When a connection fails or is rate limited, KRouter9 tries the next member in order.",
  },
  {
    number: "03",
    title: "Usage and spend ledger",
    description: "Review requests, token counts, and measured cost by period, API key, and provider in the Usage view.",
  },
  {
    number: "04",
    title: "Quota and account health",
    description: "Watch provider quota, account status, and error classes from the Quota and Providers views.",
  },
  {
    number: "05",
    title: "CLI tools and proxy pools",
    description: "Register local coding clients, set base URLs, and send outbound traffic through pooled proxies.",
  },
  {
    number: "06",
    title: "Secret-safe dashboard",
    description: "Secrets and proxy URLs stay masked. Revealing one value requires confirmation and is rate limited.",
  },
];

export default function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="border-b border-[var(--border)]">
      <div className="landing-frame landing-band grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div className="min-w-0">
          <p className="landing-eyebrow">Capabilities</p>
          <h2 id="features-title" className="landing-h2 mt-3">
            What the gateway handles
          </h2>
          <p className="mt-4 max-w-[var(--layout-reading-max)] text-base leading-6 text-[var(--text-muted)]">
            Six connected pieces cover the path from a client request to a provider response. They run in the same self-hosted process.
          </p>
        </div>

        <ol className="landing-ledger min-w-0">
          {CAPABILITIES.map((capability) => (
            <li key={capability.number} className="landing-ledger__item">
              <span className="font-mono text-[13px] leading-[18px] text-[var(--accent)]">
                {capability.number}
              </span>
              <h3 className="min-w-0 text-lg font-semibold leading-[26px] tracking-[-0.01em] text-[var(--text)]">
                {capability.title}
              </h3>
              <p className="min-w-0 text-base leading-6 text-[var(--text-muted)]">
                {capability.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
