"use client";

import { useEffect, useState } from "react";
import Icon from "@/shared/components/Icon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { DEFAULT_GATEWAY_ORIGIN, getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

const COMMAND = "npx krouter9";

const SETUP_STEPS = [
  {
    title: "Run KRouter9",
    description: "Start the gateway with npx krouter9. The server listens on the origin shown in the panel.",
  },
  {
    title: "Add providers",
    description: "Open the dashboard to add provider credentials, connections, and API keys. Environment variables work too.",
  },
  {
    title: "Point clients at the gateway",
    description: "Set each client base URL to the gateway origin with the /v1 suffix, then pick a model or combo id.",
  },
];

export default function GetStarted() {
  const { copied, copy } = useCopyToClipboard();
  // First render matches SSR; the page origin replaces it after mount.
  const [origin, setOrigin] = useState(DEFAULT_GATEWAY_ORIGIN);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOrigin(getGatewayOrigin()); }, []);

  const copiedCommand = copied === "landing";

  return (
    <section id="quickstart" className="border-b border-[var(--color-border)]">
      <div className="mx-auto grid max-w-[var(--layout-content-max)] gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-12 lg:px-8 lg:py-16">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-[var(--color-text)]">Connect a client</h2>
          <p className="mt-3 max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--color-text-muted)]">
            Start the gateway, add provider credentials in the dashboard, then set one base URL in your coding agents.
          </p>
          <ol className="mt-6 divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
            {SETUP_STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4 py-4">
                <span className="data-text shrink-0 text-xs font-semibold text-[var(--color-primary)]">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--color-text)]">{step.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-[var(--color-text-muted)]">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-code-bg)] font-mono text-[var(--color-code-fg)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
            <p className="data-text text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-code-muted)]">Shell</p>
            <button
              type="button"
              onClick={() => copy(COMMAND, "landing")}
              aria-label={copiedCommand ? "Copied" : "Copy command"}
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--button-border)] px-3 text-xs text-[var(--color-code-muted)] transition-colors hover:text-[var(--color-code-fg)]"
            >
              <Icon name={copiedCommand ? "check" : "copy"} size={15} />
              <span>{copiedCommand ? "Copied" : "Copy command"}</span>
            </button>
          </div>
          <div className="min-w-0 space-y-4 p-4 text-sm leading-6">
            <p className="break-words">
              <span className="text-[var(--color-code-muted)]">$ </span>
              {COMMAND}
            </p>
            <dl className="space-y-2 border-t border-[var(--color-border)] pt-4 text-xs">
              <div className="grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-3">
                <dt className="text-[var(--color-code-muted)]">Gateway</dt>
                <dd className="min-w-0 break-all text-[var(--color-code-fg)]">{origin}/v1</dd>
              </div>
              <div className="grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-3">
                <dt className="text-[var(--color-code-muted)]">Dashboard</dt>
                <dd className="min-w-0 break-all text-[var(--color-code-fg)]">{origin}/dashboard</dd>
              </div>
            </dl>
          </div>
          <span className="sr-only" aria-live="polite">{copiedCommand ? "Command copied" : ""}</span>
        </div>
      </div>
    </section>
  );
}
