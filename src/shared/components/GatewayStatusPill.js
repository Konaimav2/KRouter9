"use client";

import PropTypes from "prop-types";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";

const STATES = {
  checking: { label: "Checking gateway", short: "Checking", dot: "bg-[var(--text-muted)]", spin: true },
  healthy: { label: "Gateway healthy", short: "Healthy", dot: "bg-[var(--success)]" },
  stale: { label: "Gateway status stale", short: "Stale", dot: "bg-[var(--warning)]" },
  degraded: { label: "Gateway degraded", short: "Degraded", dot: "bg-[var(--warning)]" },
  unreachable: { label: "Gateway unreachable", short: "Unreachable", dot: "bg-[var(--danger)]" },
};

const POLL_MS = 15000;
const STALE_AFTER_MS = 30000;

/** Health-poll state machine. DESIGN.md 6.1. Exported hook so ServiceBanner can share state. */
export function useGatewayHealth() {
  const [state, setState] = useState("checking");
  const [version, setVersion] = useState("");
  const lastSuccessRef = useRef(0);
  const seqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const seq = ++seqRef.current;
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (cancelled || seq !== seqRef.current) return;
        if (!res.ok) {
          setState("degraded");
          return;
        }
        const data = await res.json().catch(() => ({}));
        lastSuccessRef.current = Date.now();
        setVersion(data?.version || "");
        setState("healthy");
      } catch {
        if (cancelled || seq !== seqRef.current) return;
        setState("unreachable");
      }
    }

    check();
    const interval = setInterval(check, POLL_MS);
    const staleTimer = setInterval(() => {
      if (lastSuccessRef.current && Date.now() - lastSuccessRef.current > STALE_AFTER_MS) {
        setState((current) => (current === "healthy" ? "stale" : current));
      }
    }, 5000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      clearInterval(staleTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const retry = () => {
    setState("checking");
    seqRef.current += 1;
    const seq = seqRef.current;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => {
        if (seq !== seqRef.current) return;
        if (!res.ok) return setState("degraded");
        return res.json().catch(() => ({})).then((data) => {
          lastSuccessRef.current = Date.now();
          setVersion(data?.version || "");
          setState("healthy");
        });
      })
      .catch(() => {
        if (seq === seqRef.current) setState("unreachable");
      });
  };

  return { state, version, retry };
}

export default function GatewayStatusPill({ state, version, className }) {
  const meta = STATES[state] || STATES.checking;
  return (
    <div
      role="status"
      aria-live="polite"
      title={`${meta.label}${version ? `, v${version}` : ""}`}
      className={cn(
        "flex max-w-[200px] items-center gap-2 overflow-hidden rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 sm:max-w-[220px] lg:max-w-[240px]",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0 rounded-full", meta.dot, meta.spin && "animate-pulse motion-reduce:animate-none")}
      />
      <span className="truncate text-xs font-medium text-[var(--text)]">{meta.label}</span>
      {version ? <span className="data-text hidden shrink-0 text-micro text-[var(--text-subtle)] sm:inline">v{version}</span> : null}
    </div>
  );
}

GatewayStatusPill.propTypes = {
  state: PropTypes.oneOf(Object.keys(STATES)).isRequired,
  version: PropTypes.string,
  className: PropTypes.string,
};

export { STATES as GATEWAY_STATES };
