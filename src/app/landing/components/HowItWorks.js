const ROUTING_MODELS = [
  {
    title: "Fallback",
    behavior: "Try each model in order until one succeeds.",
    cost: "One successful call",
  },
  {
    title: "Round robin",
    behavior: "Rotate the starting model across requests.",
    cost: "One successful call",
  },
  {
    title: "Fusion",
    behavior: "Run the panel in parallel, then ask a judge to synthesize.",
    cost: "Panel calls + judge call",
  },
];

const REQUEST_PATH = [
  { order: "01", text: "A client sends a request to /v1 with a model id." },
  { order: "02", text: "KRouter9 resolves the model id to a combo and applies its routing strategy." },
  { order: "03", text: "The gateway records the attempt and returns the provider response." },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="mx-auto max-w-[var(--layout-content-max)] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="max-w-[var(--layout-reading-max)]">
          <h2 className="text-xl font-semibold text-[var(--color-text)]">How routing works</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
            A model id can point to an ordered combo of provider connections. The routing strategy decides which member serves a request and how many upstream calls it costs.
          </p>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-10">
          <ul className="min-w-0 divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
            {ROUTING_MODELS.map((model) => (
              <li key={model.title} className="grid gap-1 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">{model.title}</h3>
                <div className="min-w-0">
                  <p className="text-sm leading-6 text-[var(--color-text-muted)]">{model.behavior}</p>
                  <p className="mt-1 text-xs text-[var(--color-text-subtle)]">Cost: {model.cost}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="min-w-0 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-canvas)] p-4">
            <p className="text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">Request path</p>
            <ol className="mt-3 space-y-3">
              {REQUEST_PATH.map((step) => (
                <li key={step.order} className="flex gap-3 text-sm leading-6 text-[var(--color-text-muted)]">
                  <span className="data-text shrink-0 text-xs font-semibold text-[var(--color-primary)]">{step.order}</span>
                  <span className="min-w-0">{step.text}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
