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
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-title"
      className="border-b border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="landing-frame landing-band">
        <div className="max-w-[var(--layout-reading-max)]">
          <p className="landing-eyebrow">Routing model</p>
          <h2 id="how-it-works-title" className="landing-h2 mt-3">
            How routing works
          </h2>
          <p className="mt-4 text-base leading-6 text-[var(--text-muted)]">
            A model id can point to an ordered combo of provider connections. The routing strategy decides which member serves a request and how many upstream calls it costs.
          </p>
        </div>

        <div className="landing-routing mt-8 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-raised)] shadow-[var(--shadow-panel)]">
          <div className="min-w-0 p-5 sm:p-6 lg:p-8">
            <p className="landing-eyebrow">Strategies</p>
            <ul className="mt-4 flex list-none flex-col divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] p-0">
              {ROUTING_MODELS.map((model) => (
                <li
                  key={model.title}
                  className="grid gap-1 py-4 sm:grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)] sm:gap-x-4"
                >
                  <h3 className="min-w-0 text-lg font-semibold leading-[26px] tracking-[-0.01em] text-[var(--text)]">
                    {model.title}
                  </h3>
                  <div className="min-w-0">
                    <p className="text-base leading-6 text-[var(--text-muted)]">{model.behavior}</p>
                    <p className="mt-1 text-xs leading-4 text-[var(--text-subtle)]">Cost: {model.cost}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="landing-routing__path min-w-0 bg-[var(--surface-muted)] p-5 sm:p-6 lg:p-8">
            <p className="landing-eyebrow">Request path</p>
            <ol className="mt-4 flex list-none flex-col gap-4 p-0">
              {REQUEST_PATH.map((step) => (
                <li key={step.order} className="flex gap-3">
                  <span className="shrink-0 font-mono text-[13px] font-semibold leading-[18px] text-[var(--accent)]">
                    {step.order}
                  </span>
                  <span className="min-w-0 text-base leading-6 text-[var(--text-muted)]">{step.text}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
