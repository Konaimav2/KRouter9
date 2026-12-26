const CAPABILITIES = [
  {
    number: "01",
    area: "Endpoint",
    title: "Unified endpoint",
    description: "One /v1 endpoint for chat, responses, messages, embeddings, and media requests across the configured providers.",
  },
  {
    number: "02",
    area: "Routing",
    title: "Ordered fallback routes",
    description: "Define an ordered combo for a model id. When a connection fails or is rate limited, KRouter9 tries the next member in order.",
  },
  {
    number: "03",
    area: "Usage",
    title: "Usage and spend ledger",
    description: "Review requests, token counts, and measured cost by period, API key, and provider in the Usage view.",
  },
  {
    number: "04",
    area: "Health",
    title: "Quota and account health",
    description: "Watch provider quota, account status, and error classes from the Quota and Providers views.",
  },
  {
    number: "05",
    area: "Clients",
    title: "CLI tools and proxy pools",
    description: "Register local coding clients, set base URLs, and send outbound traffic through pooled proxies.",
  },
  {
    number: "06",
    area: "Secrets",
    title: "Secret-safe dashboard",
    description: "Secrets and proxy URLs stay masked. Revealing one value requires confirmation and is rate limited.",
  },
];

export default function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="border-b border-[var(--border)]">
      <div className="landing-frame landing-band landing-capabilities">
        <div className="landing-capabilities__intro min-w-0">
          <p className="landing-eyebrow">Capabilities</p>
          <h2 id="features-title" className="landing-h2 mt-3">
            What the gateway handles
          </h2>
          <p className="landing-capabilities__lead">
            Six connected pieces cover the path from a client request to a provider response. They run in the same self-hosted process.
          </p>
        </div>

        <ol className="landing-ledger min-w-0 text-[var(--text)]">
          {CAPABILITIES.map((capability) => (
            <li key={capability.number} className="landing-ledger__item">
              <span className="landing-ledger__number data-text">{capability.number}</span>
              <div className="landing-ledger__heading">
                <h3 className="landing-ledger__title">{capability.title}</h3>
                <span className="landing-ledger__area data-text">{capability.area}</span>
              </div>
              <p className="landing-ledger__copy">{capability.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
