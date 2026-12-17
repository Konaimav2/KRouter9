const CLIENTS = ["Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode"];

const EXAMPLE_ROUTES = [
  { order: "01", route: "openai/gpt-4o-mini", note: "first member" },
  { order: "02", route: "anthropic/claude-sonnet-4-5", note: "second member" },
  { order: "03", route: "openai/gpt-4o", note: "last member" },
];

export default function RouteLedger() {
  return (
    <figure className="min-w-0 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] px-4 py-3">
        <span className="text-sm font-semibold text-[var(--color-text)]">Route ledger</span>
        <span className="data-text text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">Example route</span>
      </figcaption>
      <div className="divide-y divide-[var(--color-border)]">
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <p className="text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">Clients</p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--color-text-muted)]">
            {CLIENTS.map((client) => (
              <li key={client}>{client}</li>
            ))}
          </ul>
        </div>
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <p className="text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">Endpoint</p>
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-[var(--color-text)]">
            <span className="data-text">/v1</span>
            <span className="text-[var(--color-text-muted)]">to KRouter9</span>
          </p>
        </div>
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <p className="text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">Fallback order</p>
          <ol className="min-w-0 space-y-2">
            {EXAMPLE_ROUTES.map((item) => (
              <li key={item.order} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="data-text text-xs font-semibold text-[var(--color-primary)]">{item.order}</span>
                <span className="data-text min-w-0 break-all text-sm text-[var(--color-text)]">{item.route}</span>
                <span className="text-xs text-[var(--color-text-muted)]">{item.note}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="border-t border-[var(--color-border)] bg-[var(--color-surface-raised)] px-4 py-3 text-xs leading-5 text-[var(--color-text-muted)]">
        Requests try member 01 first, then 02, then 03 when a member cannot serve the call. This is an illustrative configuration, not live traffic.
      </p>
    </figure>
  );
}
