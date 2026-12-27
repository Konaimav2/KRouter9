"use client";

// Gateway health states and labels shared with the top bar pill (DESIGN.md 6.1).
// Full labels are used at every width in the accessible text, title, and the
// visible label above 420px; compact labels replace the visible text at
// 320-420px while the full state stays in the title and hidden text.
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

export const GATEWAY_STATES = Object.keys(GATEWAY_STATE_LABELS);

export function normalizeGatewayState(state) {
  return GATEWAY_STATE_LABELS[state] ? state : "checking";
}

export function gatewayPillTitle(state, version) {
  const normalized = normalizeGatewayState(state);
  const label = GATEWAY_STATE_LABELS[normalized];
  const versionLabel = version ? `v${version}` : "";
  return versionLabel ? `${label} ${versionLabel}` : label;
}

// Non-interactive status pill: status dot, state label, and version only.
// Retry never lives here; it belongs to the service banner (DESIGN.md 6.1/6.3).
export default function GatewayStatusPill({ state = "checking", version = "" }) {
  const normalizedState = normalizeGatewayState(state);
  const label = GATEWAY_STATE_LABELS[normalizedState];
  const shortLabel = GATEWAY_STATE_SHORT_LABELS[normalizedState];
  const versionLabel = version ? `v${version}` : "";
  const title = gatewayPillTitle(normalizedState, version);

  return (
    <div
      className={`gateway-pill gateway-pill--${normalizedState}`}
      data-state={normalizedState}
      role="status"
      aria-live="polite"
      aria-atomic="true"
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
