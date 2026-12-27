"use client";

import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Icon from "./Icon";

const COPY = {
  offline: "No internet connection. Data may be stale.",
  unreachable: "Gateway unreachable. Check the local server, then retry.",
  degraded: "Gateway is running with errors. Some requests may fail.",
  stale: "Gateway status is stale. The last check did not finish.",
};

/** DESIGN.md 6.3. Shown below the top bar for offline/stale/degraded/unreachable. */
export default function ServiceBanner({ gatewayState, onRetry }) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined") return undefined;
    // Read the real browser online/offline state once on mount; not a
    // reactive cascade off other state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOffline(!navigator.onLine);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  const condition = offline ? "offline" : ["stale", "degraded", "unreachable"].includes(gatewayState) ? gatewayState : null;
  if (!condition) return null;

  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--warning-wash)] px-4 py-2 sm:min-h-10 max-sm:min-h-12">
      <p role="status" aria-live="polite" className="m-0 flex items-center gap-2 text-sm text-[var(--text)]">
        <Icon name="warning" size={18} className="shrink-0 text-[var(--warning)]" />
        {COPY[condition]}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
      >
        Retry
      </button>
    </div>
  );
}

ServiceBanner.propTypes = {
  gatewayState: PropTypes.string,
  onRetry: PropTypes.func,
};
