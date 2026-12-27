"use client";

import { Disclosure } from "@/shared/components";

/** Collapsed routing-model explainer for the Combos page. DESIGN.md 9.2. */
export default function RoutingExplainer() {
  return (
    <Disclosure summary="How combo routing works">
      <dl className="m-0 flex flex-col gap-3 pb-1">
        <div className="min-w-0">
          <dt className="m-0 text-sm font-medium text-[var(--text)]">Fallback</dt>
          <dd className="m-0 mt-0.5 text-sm leading-5 text-[var(--text-muted)]">
            Tries each member in order. When a member fails or is rate limited, the next member in the
            chain handles the same request.
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="m-0 text-sm font-medium text-[var(--text)]">Round robin</dt>
          <dd className="m-0 mt-0.5 text-sm leading-5 text-[var(--text-muted)]">
            Rotates which member leads across requests so load spreads over the chain instead of
            always starting at the first member.
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="m-0 text-sm font-medium text-[var(--text)]">Fusion</dt>
          <dd className="m-0 mt-0.5 text-sm leading-5 text-[var(--text-muted)]">
            Sends the prompt to every member in parallel, then a judge model synthesizes one final
            answer from the panel responses.
          </dd>
        </div>
        <p className="m-0 border-t border-[var(--border-subtle)] pt-3 text-xs leading-5 text-[var(--text-muted)]">
          Send a request with the combo name as the model id to use the route. Member order matters:
          the first row is the primary member.
        </p>
      </dl>
    </Disclosure>
  );
}
