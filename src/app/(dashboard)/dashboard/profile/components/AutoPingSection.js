"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Icon,
  LoadFailedState,
  Loading,
  Panel,
  PanelBody,
  PanelHeader,
  Toggle,
  cn,
} from "@/shared/components";
import { QUOTA_AUTOPING_CONFIG } from "@/shared/constants/config";
import { OAUTH_PROVIDERS } from "@/shared/constants/providers";
import useSettingsStore from "@/store/settingsStore";

function Feedback({ status }) {
  if (!status?.message) return null;
  const isError = status.tone === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 text-sm leading-5",
        isError ? "text-[var(--danger)]" : "text-[var(--success)]"
      )}
    >
      <Icon
        name={isError ? "error" : "check_circle"}
        size={18}
        className="mt-0.5 shrink-0"
      />
      <span className="min-w-0 break-words">{status.message}</span>
    </div>
  );
}

const PROVIDER_ENTRIES = Object.entries(QUOTA_AUTOPING_CONFIG.providers || {});

export default function AutoPingSection({ settings }) {
  const patchSettings = useSettingsStore((s) => s.patchSettings);
  const [connections, setConnections] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [savingKey, setSavingKey] = useState("");
  const [status, setStatus] = useState(null);

  const loadConnections = useCallback(async () => {
    setError("");
    try {
      const res = await fetch("/api/providers?mode=full", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setConnections(Array.isArray(data.connections) ? data.connections : []);
    } catch (err) {
      setConnections(null);
      setError(err?.message || "network error");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadConnections();
  }, [loadConnections]);

  const handleToggle = async (settingsKey, providerConfig, conn, value, label) => {
    if (savingKey) return;
    const rowKey = `${settingsKey}:${conn.id}`;
    setSavingKey(rowKey);
    setStatus(null);
    const next = {
      ...providerConfig,
      connections: { ...(providerConfig.connections || {}), [conn.id]: value },
    };
    const updated = await patchSettings({ [settingsKey]: next });
    setSavingKey("");
    if (!updated) {
      setStatus({
        tone: "error",
        message: `Auto-ping for ${label} could not be saved. The previous value is still active.`,
      });
      return;
    }
    setStatus({
      tone: "success",
      message: `Auto-ping ${value ? "enabled" : "disabled"} for ${label}.`,
    });
  };

  return (
    <Panel id="auto-ping" tabIndex={-1} className="min-w-0 scroll-mt-4">
      <PanelHeader title="Auto-ping" />
      <PanelBody className="flex flex-col gap-4">
        <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
          Sends a minimal request when a 5-hour quota window resets so the next window starts
          automatically. Off by default; enable per account.
        </p>

        <Feedback status={status} />

        {loading && !connections && !error ? (
          <Loading label="Loading provider connections" rows={2} />
        ) : null}

        {error ? (
          <LoadFailedState
            title="Provider connections could not be loaded"
            message={`${error} Auto-ping toggles stay hidden until this read succeeds.`}
            onRetry={() => {
              setRetrying(true);
              loadConnections();
            }}
            retrying={retrying}
          />
        ) : null}

        {connections ? (
          <div className="flex flex-col gap-5">
            {PROVIDER_ENTRIES.map(([providerId, config], index) => {
              const settingsKey = config.settingsKey;
              const providerName =
                OAUTH_PROVIDERS[providerId]?.name ||
                (providerId ? providerId.charAt(0).toUpperCase() + providerId.slice(1) : providerId);
              const providerConfig = settings?.[settingsKey] || {};
              const toggles = providerConfig.connections || {};
              const accounts = connections.filter(
                (conn) => conn.provider === providerId && conn.authType === "oauth"
              );
              return (
                <div
                  key={providerId}
                  className={cn(
                    "flex flex-col gap-3",
                    index > 0 && "border-t border-[var(--border-subtle)] pt-4"
                  )}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="m-0 text-sm font-semibold text-[var(--text)]">{providerName}</h3>
                    <span className="data-text text-xs text-[var(--text-muted)]">
                      Ping model: {config.pingModel || "N/A"}
                    </span>
                  </div>

                  {accounts.length === 0 ? (
                    <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                      No {providerName} OAuth connections found.{" "}
                      <Link
                        href="/dashboard/providers"
                        className="hit-target inline-flex min-h-11 items-center font-medium text-[var(--accent)] underline underline-offset-4 hover:text-[var(--accent-hover)]"
                      >
                        Connect an account
                      </Link>{" "}
                      to enable auto-ping.
                    </p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] p-0">
                      {accounts.map((conn) => {
                        const rowKey = `${settingsKey}:${conn.id}`;
                        const checked = toggles[conn.id] === true;
                        const savingRow = savingKey === rowKey;
                        const label = conn.name || conn.email || conn.id;
                        const secondary =
                          conn.email && conn.email !== label ? conn.email : "OAuth account";
                        return (
                          <li
                            key={conn.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="m-0 truncate text-sm text-[var(--text)]">{label}</p>
                              <p className="m-0 truncate text-xs text-[var(--text-muted)]">
                                {secondary}
                                {conn.isActive === false ? " (paused)" : ""}
                              </p>
                            </div>
                            <div className="ms-auto flex shrink-0 items-center gap-2">
                              {savingRow ? (
                                <span className="text-xs text-[var(--text-muted)]">Saving...</span>
                              ) : null}
                              <label
                                htmlFor={`autoping-${settingsKey}-${conn.id}`}
                                className="sr-only"
                              >
                                {label} auto-ping
                              </label>
                              <Toggle
                                id={`autoping-${settingsKey}-${conn.id}`}
                                checked={checked}
                                disabled={Boolean(savingKey)}
                                onChange={(value) =>
                                  handleToggle(settingsKey, providerConfig, conn, value, label)
                                }
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
