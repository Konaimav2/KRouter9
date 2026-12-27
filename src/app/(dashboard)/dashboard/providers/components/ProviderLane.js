"use client";

import Link from "next/link";
import { Badge, Button, Panel, PanelBody, PanelHeader, Toggle } from "@/shared/components";
import { displayConnectionError } from "@/shared/utils/errorClass";
import ProviderIcon from "./ProviderIcon";
import { getConnectionStatusInfo, providerCounts } from "./providerUtils";

/**
 * One provider lane: Panel with 56px connection rows. Used for registry
 * providers, synthetic lanes and pinned custom endpoints. DESIGN.md 9.2.
 */
export default function ProviderLane({
  providerId,
  provider,
  connections,
  isCustom = false,
  href,
  onToggleProvider,
  onToggleConnection,
  onTest,
  toggling = false,
  testing = false,
  busyConnectionId = "",
}) {
  const stats = providerCounts(providerId, connections);
  const enabled = stats.total > 0 && !stats.allDisabled;
  const displayName = provider?.name || providerId;

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title={
          <Link
            href={href}
            className="hit-target inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-[var(--radius-compact)] text-[var(--text)] hover:text-[var(--accent)]"
          >
            <ProviderIcon providerId={providerId} name={displayName} size={22} />
            <span className="min-w-0">
              <span className="block min-w-0 truncate text-lg font-semibold" title={displayName}>
                {displayName}
              </span>
              {provider?.displaySlug ? (
                <span className="block break-all font-mono text-xs font-normal text-[var(--text-muted)]">
                  {provider.displaySlug}
                </span>
              ) : null}
            </span>
            {isCustom ? <Badge tone="info" compact>Custom</Badge> : null}
          </Link>
        }
        count={stats.total > 0 ? stats.total : undefined}
        actions={
          stats.total > 0 ? (
            <>
              <Toggle
                id={`lane-toggle-${providerId}`}
                checked={enabled}
                disabled={toggling}
                onChange={(next) => onToggleProvider?.(providerId, next)}
                label={toggling ? "Saving..." : "Enabled"}
                className="min-h-11"
              />
              <Button
                size="sm"
                variant="ghost"
                icon="science"
                className="w-11 px-0"
                title={`Test ${displayName} connections`}
                aria-label={`Test ${displayName} connections`}
                onClick={() => onTest?.(providerId)}
                disabled={testing || toggling}
              >
                <span className="sr-only">{testing ? "Testing" : "Test"}</span>
              </Button>
            </>
          ) : null
        }
      />
      {stats.total > 0 ? (
        <PanelBody className="min-w-0">
          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
            {stats.rows.map((conn) => {
              const status = getConnectionStatusInfo(conn);
              const label = conn.name || conn.email || conn.id;
              const errorText = displayConnectionError(conn);
              const active = conn.isActive !== false;
              return (
                <li
                  key={conn.id}
                  className="flex min-h-14 min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="m-0 truncate text-sm font-medium text-[var(--text)]" title={label}>
                      {label}
                    </p>
                    <p className="m-0 mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {conn.authType ? `${conn.authType} connection` : "Connection"}
                      {conn.email && conn.email !== label ? ` · ${conn.email}` : ""}
                      {` · Priority ${conn.priority ?? "N/A"}`}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                    {status.tone === "danger" && errorText ? (
                      <span
                        className="hidden max-w-[16rem] truncate text-xs text-[var(--danger)] sm:inline"
                        title={errorText}
                      >
                        {errorText}
                      </span>
                    ) : null}
                    <Badge tone={status.tone} dot>{status.label}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={active ? "pause" : "play_arrow"}
                      className="w-11 px-0"
                      title={active ? `Pause ${label}` : `Resume ${label}`}
                      aria-label={active ? `Pause connection ${label}` : `Resume connection ${label}`}
                      onClick={() => onToggleConnection?.(conn)}
                      disabled={busyConnectionId === conn.id || toggling}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </PanelBody>
      ) : null}
    </Panel>
  );
}
