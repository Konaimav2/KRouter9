"use client";

import { useEffect, useState } from "react";
import Icon from "@/shared/components/Icon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { DEFAULT_GATEWAY_ORIGIN, getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

const COMMAND = "npx krouter9";

const SETUP_STEPS = [
  {
    title: "Run KRouter9",
    description: "Start the gateway with npx krouter9. The server listens on the origin shown in the terminal panel.",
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
      <div className="landing-frame landing-band">
        <div className="landing-quickstart__intro">
          <p className="landing-eyebrow">Quickstart</p>
          <h2 id="quickstart-title" className="landing-h2 mt-3">
            Connect a client
          </h2>
          <p className="landing-quickstart__lead">
            Start the gateway, add provider credentials in the dashboard, then set one base URL in your coding agents.
          </p>
        </div>

        <div className="landing-quickstart__grid">
          <div className="landing-quickstart__panel min-w-0">
            <div className="code-surface landing-terminal min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)]">
              <div className="landing-terminal__bar">
                <span className="landing-terminal__label">Shell</span>
                <button
                  type="button"
                  onClick={() => copy(COMMAND, "landing")}
                  aria-label={copiedCommand ? "Copied npx krouter9 command" : "Copy npx krouter9 command"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-sans text-sm font-medium leading-5 text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <Icon name={copiedCommand ? "check" : "copy"} size={16} />
                  <span className="grid text-center">
                    <span className={copiedCommand ? "invisible col-start-1 row-start-1" : "visible col-start-1 row-start-1"}>Copy command</span>
                    <span aria-hidden="true" className={copiedCommand ? "visible col-start-1 row-start-1" : "invisible col-start-1 row-start-1"}>Copied</span>
                  </span>
                </button>
              </div>
              <div className="landing-terminal__body min-w-0">
                <p className="landing-terminal__command break-words">
                  <span aria-hidden="true" className="text-[var(--code-muted)]">$ </span>
                  <span className="font-mono text-[var(--code-fg)]">{COMMAND}</span>
                </p>
                <dl className="landing-terminal__meta">
                  <div className="landing-terminal__meta-row">
                    <dt>Gateway</dt>
                    <dd className="break-all">{origin}/v1</dd>
                  </div>
                  <div className="landing-terminal__meta-row">
                    <dt>Dashboard</dt>
                    <dd className="break-all">{origin}/dashboard</dd>
                  </div>
                </dl>
              </div>
              <span className="sr-only" aria-live="polite">{copiedCommand ? "Copied to clipboard" : ""}</span>
            </div>
          </div>

          <ol className="landing-steps min-w-0">
            {SETUP_STEPS.map((step, index) => (
              <li key={step.title} className="landing-steps__item">
                <span className="landing-steps__number data-text">{String(index + 1).padStart(2, "0")}</span>
                <div className="landing-steps__body min-w-0">
                  <h3 className="landing-steps__title">{step.title}</h3>
                  <p className="landing-steps__copy">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
