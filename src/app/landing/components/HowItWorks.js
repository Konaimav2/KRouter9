const ROUTING_MODELS = [
  {
    index: "01",
    tag: "Sequential",
    title: "Fallback",
    behavior: "Try each model in order until one succeeds.",
    cost: "One successful call",
  },
  {
    index: "02",
    tag: "Rotating",
    title: "Round robin",
    behavior: "Rotate the starting model across requests.",
    cost: "One successful call",
  },
  {
    index: "03",
    tag: "Panel and judge",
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
        <div className="landing-routing__intro">
          <div className="min-w-0">
            <p className="landing-eyebrow">Routing model</p>
            <h2 id="how-it-works-title" className="landing-h2 mt-3">
              How routing works
            </h2>
          </div>
          <p className="landing-routing__lead">
            A model id can point to an ordered combo of provider connections. The routing strategy decides which member serves a request and how many upstream calls it costs.
          </p>
        </div>

        <div className="landing-routing mt-8 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-raised)] shadow-[var(--shadow-panel)]">
          <div className="landing-routing__strategies min-w-0">
            <div className="landing-routing__head">
              <p className="landing-eyebrow">Strategies</p>
              <span className="landing-routing__head-note data-text">Selected per combo</span>
            </div>
            <ul className="landing-routing__list">
              {ROUTING_MODELS.map((model) => (
                <li key={model.title} className="landing-routing__row">
                  <div className="landing-routing__row-head">
                    <span className="landing-routing__index data-text">{model.index}</span>
                    <h3 className="landing-routing__title">{model.title}</h3>
                    <span className="landing-routing__tag data-text">{model.tag}</span>
                  </div>
                  <p className="landing-routing__behavior">{model.behavior}</p>
                  <p className="landing-routing__cost">
                    <span>Cost</span>
                    <span className="landing-routing__cost-value">{model.cost}</span>
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="landing-routing__path min-w-0">
            <p className="landing-eyebrow">Request path</p>
            <ol className="landing-routing__steps">
              {REQUEST_PATH.map((step) => (
                <li key={step.order} className="landing-routing__step">
                  <span className="landing-routing__step-index">{step.order}</span>
                  <span className="landing-routing__step-text">{step.text}</span>
                </li>
              ))}
            </ol>
            <p className="landing-routing__note">
              Combos apply to one model id, so clients keep a single base URL while routing changes behind it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
