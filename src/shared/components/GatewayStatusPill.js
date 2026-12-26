"use client";

// Gateway health states and labels shared with the top bar pill (DESIGN.md 6.1).
export const GATEWAY_STATE_LABELS = {
  checking: "Checking gateway",
  healthy: "Gateway healthy",
  stale: "Gateway status stale",
  degraded: "Gateway degraded",
  unreachable: "Gateway unreachable",
};

export const GATEWAY_STATE_SHORT_LABELS = {
  checking: "Checking",
  healthy: "Healthy",
  stale: "Stale",
  degraded: "Degraded",
  unreachable: "Unreachable",
};

export default function GatewayStatusPill({ state = "checking", version = "" }) {
  const normalizedState = GATEWAY_STATE_LABELS[state] ? state : "checking";
  const label = GATEWAY_STATE_LABELS[normalizedState];
  const shortLabel = GATEWAY_STATE_SHORT_LABELS[normalizedState];
  const versionLabel = version ? `v${version}` : "";
  const title = versionLabel ? `${label} ${versionLabel}` : label;

  return (
    <div
      className={`gateway-pill gateway-pill--${normalizedState}`}
      role="status"
      aria-live="polite"
      title={title}
    >
      <span className="gateway-pill__dot" aria-hidden="true" />
      <span className="gateway-pill__label">
        <span className="gateway-pill__label-full">{label}</span>
        <span className="gateway-pill__label-short" aria-hidden="true">{shortLabel}</span>
      </span>
      {versionLabel ? <span className="gateway-pill__version">{versionLabel}</span> : null}
    </div>
  );
}

