"use client";

/**
 * ModelAvailabilityBadge — compact inline status indicator
 *
 * Shows the current model availability state with a disclosure popover for
 * unhealthy models and cooldown clearing. Uses opaque Warm Relay status pills.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/shared/components";
import Icon from "@/shared/components/Icon";
import { useNotificationStore } from "@/store/notificationStore";

const STATUS_CONFIG = {
  available: { icon: "check_circle", tone: "success", label: "Available" },
  cooldown: { icon: "schedule", tone: "warning", label: "Cooldown" },
  unavailable: { icon: "error", tone: "danger", label: "Unavailable" },
  unknown: { icon: "help", tone: "muted", label: "Unknown" },
};

const TONE_TEXT = {
  success: "text-[var(--success)]",
  warning: "text-[var(--warning)]",
  danger: "text-[var(--danger)]",
  muted: "text-[var(--text-muted)]",
};

export default function ModelAvailabilityBadge() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [clearing, setClearing] = useState(null);
  const ref = useRef(null);
  const notify = useNotificationStore();

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/models/availability");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // silent fail — will retry
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  // Close popover on outside click or Escape.
  useEffect(() => {
    if (!expanded) return undefined;
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setExpanded(false);
    };
    const handleKeyDown = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setExpanded(false);
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [expanded]);

  const handleClearCooldown = async (provider, model) => {
    setClearing(`${provider}:${model}`);
    try {
      const res = await fetch("/api/models/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clearCooldown", provider, model }),
      });
      if (res.ok) {
        notify.success(`Cooldown cleared for ${model}`);
        await fetchStatus();
      } else {
        notify.error("Failed to clear cooldown");
      }
    } catch {
      notify.error("Failed to clear cooldown");
    } finally {
      setClearing(null);
    }
  };

  if (loading) return null;

  const models = data?.models || [];
  const unavailableCount = data?.unavailableCount || models.filter((m) => m.status !== "available").length;
  const isHealthy = unavailableCount === 0;

  // Group unhealthy models by provider
  const byProvider = {};
  models.forEach((m) => {
    if (m.status === "available") return;
    const key = m.provider || "unknown";
    if (!byProvider[key]) byProvider[key] = [];
    byProvider[key].push(m);
  });

  const summaryLabel = isHealthy
    ? "All models operational"
    : `${unavailableCount} model${unavailableCount !== 1 ? "s" : ""} with issues`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls="model-availability-panel"
        className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)]"
      >
        <span aria-hidden="true" className={`inline-flex items-center ${isHealthy ? "text-[var(--success)]" : "text-[var(--warning)]"}`}>
          <Icon name={isHealthy ? "check_circle" : "warning"} size={14} />
        </span>
        <span>{summaryLabel}</span>
        <Icon
          name="expand_more"
          size={14}
          className={`text-[var(--text-muted)] transition-transform duration-[var(--duration-fast)] ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded && (
        <div
          id="model-availability-panel"
          role="region"
          aria-label="Model status"
          className="absolute end-0 top-full z-[var(--z-popover)] mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-menu)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-2">
            <div className="flex items-center gap-2">
              <Icon
                name={isHealthy ? "check_circle" : "warning"}
                size={16}
                className={isHealthy ? "text-[var(--success)]" : "text-[var(--warning)]"}
              />
              <span className="text-sm font-semibold text-[var(--text)]">Model status</span>
            </div>
            <button
              onClick={fetchStatus}
              type="button"
              aria-label="Refresh model status"
              className="inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              title="Refresh"
            >
              <Icon name="refresh" size={14} />
            </button>
          </div>

          <div className="max-h-60 overflow-y-auto px-4 py-3">
            {isHealthy ? (
              <p className="py-2 text-center text-sm text-[var(--text-muted)]">
                All models are responding normally.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {Object.entries(byProvider).map(([provider, provModels]) => (
                  <div key={provider}>
                    <p className="mb-1.5 text-xs font-semibold capitalize text-[var(--text)]">{provider}</p>
                    <div className="flex flex-col gap-1">
                      {provModels.map((m) => {
                        const status = STATUS_CONFIG[m.status] || STATUS_CONFIG.unknown;
                        const isClearing = clearing === `${m.provider}:${m.model}`;
                        return (
                          <div
                            key={`${m.provider}-${m.model}`}
                            className="flex items-center justify-between gap-2 rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2.5 py-1.5"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Icon
                                name={status.icon === "schedule" ? "refresh" : status.icon === "help" ? "info" : status.icon}
                                size={14}
                                className={`shrink-0 ${TONE_TEXT[status.tone] || TONE_TEXT.muted}`}
                              />
                              <span className="truncate font-mono text-xs text-[var(--text)]">{m.model}</span>
                            </div>
                            {m.status === "cooldown" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleClearCooldown(m.provider, m.model)}
                                disabled={isClearing}
                                className="shrink-0 px-2"
                              >
                                {isClearing ? "Clearing..." : "Clear"}
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
