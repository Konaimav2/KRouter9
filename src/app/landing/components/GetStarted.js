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
  const { copied, copy } = useCopyToClipboard(1600);
  // First render matches SSR; the page origin replaces it after mount.
  const [origin, setOrigin] = useState(DEFAULT_GATEWAY_ORIGIN);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOrigin(getGatewayOrigin()); }, []);

  const copiedCommand = copied === "landing";

  return (
    <section id="quickstart" aria-labelledby="quickstart-title" className="border-b border-[var(--border)]">
      <div className="landing-frame landing-band grid gap-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16">
        <div className="min-w-0">
          <p className="landing-eyebrow">Quickstart</p>
          <h2 id="quickstart-title" className="landing-h2 mt-3">
            Connect a client
          </h2>
          <p className="mt-4 max-w-[var(--layout-reading-max)] text-base leading-6 text-[var(--text-muted)]">
            Start the gateway, add provider credentials in the dashboard, then set one base URL in your coding agents.
          </p>
          <ol className="mt-6 list-none divide-y divide-[var(--border)] border-y border-[var(--border)] p-0">
            {SETUP_STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4 py-4">
                <span className="shrink-0 font-mono text-[13px] font-semibold leading-[18px] text-[var(--accent)]">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold leading-6 text-[var(--text)]">{step.title}</h3>
                  <p className="mt-1 text-base leading-6 text-[var(--text-muted)]">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="code-surface min-w-0 self-start overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-2">
            <p className="text-[11px] font-semibold uppercase leading-4 tracking-[0.04em] text-[var(--text-subtle)]">
              Shell
            </p>
            <button
              type="button"
              onClick={() => copy(COMMAND, "landing")}
              aria-label={copiedCommand ? "Copied npx krouter9 command" : "Copy npx krouter9 command"}
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-sans text-sm font-medium leading-5 text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              <Icon name={copiedCommand ? "check" : "copy"} size={16} />
              <span className="grid text-center">
                <span className={`col-start-1 row-start-1 ${copiedCommand ? "invisible" : "visible"}`}>Copy command</span>
                <span aria-hidden="true" className={`col-start-1 row-start-1 ${copiedCommand ? "visible" : "invisible"}`}>Copied</span>
              </span>
            </button>
          </div>
          <div className="min-w-0 space-y-4 p-4 text-[13px] leading-[18px]">
            <p className="break-words">
              <span className="text-[var(--code-muted)]">$ </span>
              <span className="font-mono text-[var(--code-fg)]">{COMMAND}</span>
            </p>
            <dl className="m-0 space-y-2 border-t border-[var(--border-subtle)] pt-4 text-xs leading-4">
              <div className="grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-3">
                <dt className="text-[var(--code-muted)]">Gateway</dt>
                <dd className="m-0 min-w-0 break-all font-mono text-[13px] leading-[18px] text-[var(--code-fg)]">{origin}/v1</dd>
              </div>
              <div className="grid gap-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-3">
                <dt className="text-[var(--code-muted)]">Dashboard</dt>
                <dd className="m-0 min-w-0 break-all font-mono text-[13px] leading-[18px] text-[var(--code-fg)]">{origin}/dashboard</dd>
              </div>
            </dl>
          </div>
          <span className="sr-only" aria-live="polite">{copiedCommand ? "Copied to clipboard" : ""}</span>
        </div>
      </div>
    </section>
  );
}
