import Icon from "@/shared/components/Icon";

const CAPABILITIES = [
  {
    icon: "api",
    title: "Unified endpoint",
    description: "One /v1 endpoint for chat, responses, messages, embeddings, and media requests across the configured providers.",
  },
  {
    icon: "route",
    title: "Ordered fallback routes",
    description: "Define an ordered combo for a model id. When a connection fails or is rate limited, KRouter9 tries the next member in order.",
  },
  {
    icon: "query_stats",
    title: "Usage and spend ledger",
    description: "Review requests, token counts, and measured cost by period, API key, and provider in the Usage view.",
  },
  {
    icon: "shield_lock",
    title: "Quota and account health",
    description: "Watch provider quota, account status, and error classes from the Quota and Providers views.",
  },
  {
    icon: "terminal",
    title: "CLI tools and proxy pools",
    description: "Register local coding clients, set base URLs, and send outbound traffic through pooled proxies.",
  },
  {
    icon: "key",
    title: "Secret-safe dashboard",
    description: "Secrets and proxy URLs stay masked. Revealing one value requires confirmation and is rate limited.",
  },
];

export default function Features() {
  return (
    <section id="features" className="border-b border-[var(--color-border)]">
      <div className="mx-auto grid max-w-[var(--layout-content-max)] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12 lg:px-8 lg:py-16">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-[var(--color-text)]">What the gateway handles</h2>
          <p className="mt-3 max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--color-text-muted)]">
            Six connected pieces cover the path from a client request to a provider response. They run in the same self-hosted process.
          </p>
        </div>
        <ul className="min-w-0 divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
          {CAPABILITIES.map((capability) => (
            <li key={capability.title} className="flex gap-3 py-4 sm:gap-4">
              <Icon name={capability.icon} size={18} className="mt-0.5 shrink-0 text-[var(--color-text-subtle)]" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">{capability.title}</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">{capability.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
