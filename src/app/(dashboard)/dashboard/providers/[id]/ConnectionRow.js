"use client";

import { createPortal } from "react-dom";
import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef } from "react";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import { normalizeErrorClass, errorClassLabel, displayConnectionError } from "@/shared/utils/errorClass";
import PropTypes from "prop-types";
import { Badge, Toggle, Tooltip } from "@/shared/components";
import { useCooldownNow } from "@/shared/hooks/useCooldownNow";
import CooldownTimer from "./CooldownTimer";

export default function ConnectionRow({ connection, proxyPools, isOAuth, index = 0, isFirst, isLast, onMoveUp, onMoveDown, onToggleActive, onUpdateProxy, onEdit, onDelete, oneByOneStatus = null, autoPing = null }) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [proxyDropdownStyle, setProxyDropdownStyle] = useState(null);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const proxyDropdownRef = useRef(null);
  const proxyBtnRef = useRef(null);

  const proxyPoolMap = new Map((proxyPools || []).map((pool) => [pool.id, pool]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy = connection.providerSpecificData?.connectionProxyEnabled === true && (!!connection.providerSpecificData?.connectionProxyUrl || !!connection.providerSpecificData?.connectionProxyUrlMasked);
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;
  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId
      ? `Pool: ${boundProxyPoolId} (inactive/missing)`
      : hasLegacyProxy
        ? "Legacy proxy (credentials hidden)"
        : "";
  const autoPingTooltip = autoPing?.provider === "codex"
    ? "Auto-starts the next 5h Codex window after reset by sending a tiny request. Consumes a small amount of quota."
    : "When your 5h quota runs out, auto-sends a request the moment it resets so a new window starts right away.";

  let maskedProxyUrl = "";
  // Server-masked fields only: never render a raw proxy URL (see proxyMask.js).
  const rawMasked = boundProxyPool?.proxyUrlMasked
    || connection.providerSpecificData?.connectionProxyUrlMasked;
  if (rawMasked) {
    maskedProxyUrl = rawMasked;
  }

  const noProxyText = boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";

  let proxyBadgeVariant = "default";
  if (boundProxyPool?.isActive === true) {
    proxyBadgeVariant = "success";
  } else if (boundProxyPoolId || hasLegacyProxy) {
    proxyBadgeVariant = "error";
  }

  // Render via portal + fixed positioning so ancestor overflow (scrollable
  // connections list) can't clip the dropdown
  const toggleProxyDropdown = () => {
    if (showProxyDropdown) {
      setShowProxyDropdown(false);
      return;
    }
    const rect = proxyBtnRef.current?.getBoundingClientRect();
    if (!rect) {
      setShowProxyDropdown(true);
      return;
    }
    const estimatedHeight = ((proxyPools?.length || 0) + 1) * 44 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flipUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    setProxyDropdownStyle({
      position: "fixed",
      insetInlineEnd: window.innerWidth - rect.right,
      ...(flipUp
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.max(rect.top - 8, 120) }
        : { top: rect.bottom + 4, maxHeight: Math.max(spaceBelow - 8, 120) }),
    });
    setShowProxyDropdown(true);
  };

  // Close dropdown when clicking outside, scrolling, or resizing
  useEffect(() => {
    if (!showProxyDropdown) return;
    const handleClick = (e) => {
      if (
        proxyDropdownRef.current?.contains(e.target) ||
        proxyBtnRef.current?.contains(e.target)
      ) return;
      setShowProxyDropdown(false);
    };
    const handleScroll = (e) => {
      if (
        e?.target instanceof Node &&
        (proxyDropdownRef.current?.contains(e.target) || proxyBtnRef.current?.contains(e.target))
      ) return;
      setShowProxyDropdown(false);
    };
    const close = () => setShowProxyDropdown(false);
    document.addEventListener("mousedown", handleClick);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [showProxyDropdown]);

  const handleSelectProxy = async (poolId) => {
    setUpdatingProxy(true);
    try {
      await onUpdateProxy(poolId === "__none__" ? null : poolId);
    } finally {
      setUpdatingProxy(false);
      setShowProxyDropdown(false);
    }
  };

  const rowAuthType = connection.authType || (isOAuth ? "oauth" : "apikey");
  const isOAuthConnection = rowAuthType === "oauth";
  const isCookieConnection = rowAuthType === "cookie";
  const authIcon = isCookieConnection ? "cookie" : isOAuthConnection ? "lock" : "key";
  const authLabel = isOAuthConnection ? "OAuth" : isCookieConnection ? "Cookie" : "API Key";
  const displayName = connection.name?.trim()
    || connection.email?.trim()
    || connection.displayName?.trim()
    || (isOAuthConnection ? "OAuth Account" : isCookieConnection ? "Cookie Account" : "API Key");
  const secondaryDisplayName = connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()
    ? connection.email.trim()
    : connection.name?.trim() && connection.displayName?.trim() && connection.name.trim() !== connection.displayName.trim()
      ? connection.displayName.trim()
      : null;

  // Use useState + useEffect for impure Date.now() to avoid calling during render

  // Get earliest model lock timestamp (useEffect handles the Date.now() comparison)
  const modelLockUntil = Object.entries(connection)
    .filter(([k]) => k.startsWith("modelLock_"))
    .map(([, v]) => v)
    .filter(v => !!v)
    .sort()[0] || null;

  // Shared 1s clock (one interval for the whole list, not one per row). The
  // snapshot is a timestamp, so comparing is pure.
  const cooldownNow = useCooldownNow();
  const isCooldown = !!modelLockUntil && new Date(modelLockUntil).getTime() > cooldownNow;
  // Determine effective status (override unavailable if cooldown expired)
  const effectiveStatus = (connection.testStatus === "unavailable" && !isCooldown)
    ? "active"  // Cooldown expired, treat as active
    : connection.testStatus;

  const getStatusVariant = () => getConnectionStatusVariant(connection.isActive, effectiveStatus);

  const getOneByOneVariant = () => {
    if (!oneByOneStatus) return "default";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return "error";
    if (oneByOneStatus.state === "testing") return "primary";
    return "default";
  };

  const getOneByOneLabel = () => {
    if (!oneByOneStatus) return null;
    if (oneByOneStatus.state === "queued") return "queued";
    if (oneByOneStatus.state === "testing") return "testing";
    if (oneByOneStatus.state === "success") return "success";
    if (oneByOneStatus.state === "failed") return oneByOneStatus.error ? `failed: ${oneByOneStatus.error}` : "failed";
    return null;
  };

  const errorClass = connection.lastError ? normalizeErrorClass(connection) : null;
  const displayError = displayConnectionError(connection);
  const enabled = connection.isActive !== false;
  const testErrorClass = errorClass && errorClass !== "unknown" ? errorClass : null;
  const testStatusLabel = testErrorClass
    ? `Last test: ${errorClassLabel(testErrorClass)}`
    : enabled && effectiveStatus && effectiveStatus !== "active" && effectiveStatus !== "success"
      ? `Last test: ${effectiveStatus}`
      : null;
  const testStatusVariant = testErrorClass
    ? testErrorClass === "ratelimited"
      ? "warning"
      : testErrorClass === "network"
        ? "info"
        : "error"
    : getStatusVariant();

  return (
    <div className={`provider-connection-row grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-3 px-2 py-3 transition-colors hover:bg-[var(--surface-hover)] sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:items-center ${connection.isActive === false ? "bg-[var(--surface-muted)]" : ""}`}>
      <span className="flex h-full min-h-12 items-center justify-center border-e border-[var(--border)] font-mono text-xs tabular-nums text-[var(--accent)]">{String(connection.priority > 0 ? connection.priority : index + 1).padStart(2, "0")}</span>
      <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center sm:gap-3">
        {/* Priority arrows */}
        <div className="flex shrink-0 flex-col">
          <button
            onClick={onMoveUp}
            disabled={isFirst}
            aria-label={`Move ${connection.name || connection.email || connection.displayName || "connection"} up`}
            className={`inline-flex size-11 items-center justify-center rounded-[var(--radius-compact)] ${isFirst ? "cursor-not-allowed text-[var(--text-muted)] opacity-40" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"}`}
          >
            <Icon name="arrow_upward" size={15} />
          </button>
          <button
            onClick={onMoveDown}
            disabled={isLast}
            aria-label={`Move ${connection.name || connection.email || connection.displayName || "connection"} down`}
            className={`inline-flex size-11 items-center justify-center rounded-[var(--radius-compact)] ${isLast ? "cursor-not-allowed text-[var(--text-muted)] opacity-40" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"}`}
          >
            <Icon name="arrow_downward" size={15} />
          </button>
        </div>
        <Icon name={authIcon} size={17} className="shrink-0 text-[var(--text-muted)]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[var(--text)]">{displayName}</p>
          {secondaryDisplayName && (
            <p className="truncate text-xs text-[var(--text-muted)]">{secondaryDisplayName}</p>
          )}
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            <Badge variant={enabled ? "success" : "default"} size="sm" dot>
              {enabled ? "Enabled" : "Disabled"}
            </Badge>
            <Badge variant="default" size="sm">
              {authLabel}
            </Badge>
            {testStatusLabel && (
              <Badge variant={testStatusVariant} size="sm">
                {testStatusLabel}
              </Badge>
            )}
            {hasAnyProxy && (
              <Badge variant={proxyBadgeVariant} size="sm">
                Proxy
              </Badge>
            )}
            {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
            {displayError && connection.isActive !== false && (
              <span className="max-w-full truncate text-xs text-[var(--danger)] sm:max-w-[300px]" title={displayError}>
                {displayError}
              </span>
            )}
            {connection.globalPriority && (
              <span className="text-xs text-[var(--text-muted)]">Auto: {connection.globalPriority}</span>
            )}
            {getOneByOneLabel() && (
              <Badge variant={getOneByOneVariant()} size="sm">
                {getOneByOneLabel()}
              </Badge>
            )}
          </div>
          {hasAnyProxy && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="max-w-full truncate text-micro text-[var(--text-muted)] sm:max-w-[420px]" title={proxyDisplayText}>
                {proxyDisplayText}
              </span>
              {maskedProxyUrl && (
                <code className="max-w-full truncate rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1 py-0.5 font-mono text-micro text-[var(--text-muted)] sm:max-w-[260px]">
                  {maskedProxyUrl}
                </code>
              )}
              {noProxyText && (
                <span className="max-w-full truncate text-micro text-[var(--text-muted)] sm:max-w-[320px]" title={noProxyText}>
                  no_proxy: {noProxyText}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="col-span-2 flex w-full flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:w-auto sm:flex-nowrap sm:justify-end">
        <div className="grid flex-1 grid-cols-3 gap-1 sm:flex sm:flex-none">
          {/* Proxy button with inline dropdown */}
          {(proxyPools || []).length > 0 && (
            <div>
              <button
                ref={proxyBtnRef}
                onClick={toggleProxyDropdown}
                className={`flex min-h-11 w-full min-w-11 flex-col items-center justify-center rounded-[var(--radius-compact)] px-2 py-1 transition-colors hover:bg-[var(--surface-muted)] ${hasAnyProxy ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--accent)]"}`}
                disabled={updatingProxy}
              >
                <Icon name={updatingProxy ? "progress_activity" : "lan"} size={18} className={updatingProxy ? "animate-spin" : ""} />
                <span className="text-micro leading-tight">Proxy</span>
              </button>
              {showProxyDropdown && typeof document !== "undefined" && createPortal(
                <div
                  ref={proxyDropdownRef}
                  style={proxyDropdownStyle}
                  className="z-[var(--z-popover)] max-w-[78vw] min-w-[160px] overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] py-1 shadow-[var(--shadow-menu)]"
                >
                  <button
                    onClick={() => handleSelectProxy("__none__")}
                    aria-selected={!boundProxyPoolId}
                    className={`provider-menu-item ${!boundProxyPoolId ? "text-[var(--accent)]" : ""}`}
                  >
                    None
                  </button>
                  {(proxyPools || []).map((pool) => (
                    <button
                      key={pool.id}
                      onClick={() => handleSelectProxy(pool.id)}
                      aria-selected={boundProxyPoolId === pool.id}
                      className={`provider-menu-item ${boundProxyPoolId === pool.id ? "text-[var(--accent)]" : ""}`}
                    >
                      {pool.name}
                    </button>
                  ))}
                </div>,
                document.body
              )}
            </div>
          )}
          {autoPing && (
            <Tooltip text={autoPingTooltip}>
              <button
                onClick={() => autoPing.onToggle(!autoPing.on)}
                className={`flex min-h-11 w-full min-w-11 flex-col items-center justify-center rounded-[var(--radius-compact)] px-2 py-1 transition-colors hover:bg-[var(--surface-muted)] ${autoPing.on ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--accent)]"}`}
              >
                <Icon name="bolt" size={18} />
                <span className="text-micro leading-tight">Auto-ping</span>
              </button>
            </Tooltip>
          )}
          <button onClick={onEdit} className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-compact)] px-2 py-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]">
            <Icon name="edit" size={18} />
            <span className="text-micro leading-tight">Edit</span>
          </button>
          <button onClick={onDelete} className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-compact)] px-2 py-1 text-[var(--danger)] transition-colors hover:bg-[var(--danger-pill-bg)]">
            <Icon name="delete" size={18} />
            <span className="text-micro leading-tight">Delete</span>
          </button>
        </div>
        <Toggle
          size="sm"
          checked={connection.isActive ?? true}
          onChange={onToggleActive}
          title={connection.isActive ?? true ? "Disable connection" : "Enable connection"}
        />
      </div>
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    modelLockUntil: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
    globalPriority: PropTypes.number,
  }).isRequired,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    proxyUrl: PropTypes.string,
    noProxy: PropTypes.string,
    isActive: PropTypes.bool,
  })),
  isOAuth: PropTypes.bool.isRequired,
  index: PropTypes.number,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  oneByOneStatus: PropTypes.shape({
    state: PropTypes.string,
    error: PropTypes.string,
  }),
  autoPing: PropTypes.shape({
    on: PropTypes.bool,
    onToggle: PropTypes.func,
    provider: PropTypes.string,
  }),
};
