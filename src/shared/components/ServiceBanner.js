"use client";

// Copy per condition (DESIGN.md 6.3). Browser offline wins over gateway state
// because no health check can complete while the browser reports offline.
export function serviceBannerCopy(state, browserOffline) {
  if (browserOffline) return "No internet connection. Data may be stale.";
  if (state === "unreachable") return "Gateway unreachable. Check the local server, then retry.";
  if (state === "degraded") return "Gateway is running with errors. Some requests may fail.";
  if (state === "stale") return "Gateway status is stale. The last check did not finish.";
  return null;
}

export function serviceBannerCondition(state, browserOffline) {
  if (browserOffline) return "offline";
  if (state === "unreachable" || state === "degraded" || state === "stale") return state;
  return null;
}

// Sticky service banner: a plain non-modal flex container. Only the message
// span carries role="status" aria-live="polite"; Retry is a sibling button
// outside that live region.
export default function ServiceBanner({ state = "checking", browserOffline = false, onRetry }) {
  const copy = serviceBannerCopy(state, browserOffline);
  if (!copy) return null;
  const condition = serviceBannerCondition(state, browserOffline);

  return (
    <div className={`service-banner service-banner--${condition}`} data-condition={condition} role="presentation">
      <span className="service-banner__mark" aria-hidden="true" />
      <span className="service-banner__message" role="status" aria-live="polite" aria-atomic="true">{copy}</span>
      <button type="button" className="wr-btn wr-btn--secondary service-banner__retry" onClick={onRetry}>Retry</button>
    </div>
  );
}
