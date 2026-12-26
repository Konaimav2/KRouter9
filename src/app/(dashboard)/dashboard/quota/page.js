"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import ProviderIcon from "@/shared/components/ProviderIcon";
import Toggle from "@/shared/components/Toggle";
import Tooltip from "@/shared/components/Tooltip";
import PageHeader from "@/shared/components/PageHeader";
import LoadFailedState from "@/shared/components/LoadFailedState";
import Badge from "@/shared/components/Badge";
import Button from "@/shared/components/Button";
import { ConfirmModal, EditConnectionModal, Modal, CardSkeleton } from "@/shared/components";
import { USAGE_SUPPORTED_PROVIDERS, AI_PROVIDERS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  ERROR_CLASSES,
  normalizeErrorClass,
  errorClassLabel,
} from "@/shared/utils/errorClass";
import {
  parseQuotaData,
  calculatePercentage,
  filterQuotasByVisibility,
  getHiddenQuotaRows,
  getQuotaVisibilityKey,
  getConnectionLabel,
  sortVisibleConnections,
  buildLoadingState,
  filterQuotaStateByConnections,
  getConnectionsEmptyMessage,
  getSafePagination,
  getSafeTotals,
  shouldResetPage,
  getPaginationPageValue,
  getProviderOptions,
  reconcileConnectionsPage,
  getQuotaCache,
  setQuotaCache,
  QUOTA_CACHE_KEY,
  REFRESH_INTERVAL_MS,
  CLAUDE_REFRESH_INTERVAL_MS,
  DEPLETED_QUOTA_THRESHOLD,
  AUTO_REFRESH_STORAGE_KEY,
  ACCOUNT_PAGE_SIZE_OPTIONS,
  ACCOUNT_PAGE_SIZE_MAX,
  ACCOUNT_FILTER_OPTIONS,
  QUOTA_SORT_OPTIONS,
  maskEmail,
  formatResetTime,
  getRemainingPercentage,
  getConnectionsPaginationSummary,
} from "../usage/components/ProviderLimits/utils";

const QUOTA_FETCH_TIMEOUT_MS = 30000;

const KIRO_METHOD_LABELS = {
  "builder-id": "AWS Builder ID",
  idc: "IAM Identity Center",
  google: "Google",
  github: "GitHub",
  imported: "Imported Token",
  api_key: "API Key",
};

const AUTO_PING_SETTINGS_KEYS = {
  claude: "claudeAutoPing",
  codex: "codexAutoPing",
};

const AUTO_PING_TOOLTIPS = {
  claude: "When your 5h quota runs out, auto-sends a request the moment it resets so a new window starts right away.",
  codex: "Auto-starts the next 5h Codex window after reset by sending a tiny request. Consumes a small amount of quota.",
};

const ERROR_STATUSES = ["error", "expired", "unavailable", "refresh-invalid"];

const ERROR_CLASS_TONES = {
  "auth-invalid": "error",
  "refresh-invalid": "error",
  ratelimited: "warning",
  network: "info",
  unknown: "default",
};

async function fetchConnectionsPage(
  { targetPage, pageSize, accountFilter, providerFilter, expiringFirst },
  fetchImpl = fetch,
) {
  const params = new URLSearchParams({
    page: String(targetPage),
    pageSize: String(pageSize),
    accountStatus: accountFilter,
    sort: expiringFirst ? "expiring" : "name",
  });

  if (providerFilter !== "all") {
    params.set("provider", providerFilter);
  }

  const response = await fetchImpl(`/api/providers/client?${params.toString()}`);
  if (!response.ok) throw new Error("Failed to fetch connections");
  return response.json();
}

function providerDisplayName(providerId) {
  return AI_PROVIDERS?.[providerId]?.name || providerId || "";
}

function kiroMethodLabel(conn) {
  const m = conn.providerSpecificData?.authMethod;
  if (m && KIRO_METHOD_LABELS[m]) return KIRO_METHOD_LABELS[m];
  return conn.authType === "api_key" ? "API Key" : "OAuth";
}

function getConnectionSecondaryLabel(connection) {
  if (
    connection.name?.trim() &&
    connection.email?.trim() &&
    connection.name.trim() !== connection.email.trim()
  ) {
    return connection.email.trim();
  }
  if (
    connection.name?.trim() &&
    connection.displayName?.trim() &&
    connection.name.trim() !== connection.displayName.trim()
  ) {
    return connection.displayName.trim();
  }
  return null;
}

function kiroRegion(conn) {
  const region = conn.providerSpecificData?.region;
  if (region) return region;
  const arn = conn.providerSpecificData?.profileArn;
  const seg = typeof arn === "string" ? arn.split(":")[3] : "";
  return seg || "";
}

function getCodexResetCreditCount(quota) {
  const value = quota?.raw?.resetCredits?.availableCount;
  const count = typeof value === "number" ? value : Number(value);
  return Number.isFinite(count) ? Math.max(0, count) : 0;
}

function formatCreditDate(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "N/A";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatTimeRemaining(value) {
  if (!value) return "N/A";
  const diffMs = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return "N/A";
  if (diffMs <= 0) return "Expired";
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
}

function formatResetTimeDisplay(resetTime) {
  if (!resetTime) return null;
  try {
    const resetDate = new Date(resetTime);
    if (!Number.isFinite(resetDate.getTime())) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    let dayStr = "";
    if (resetDate >= today && resetDate < tomorrow) {
      dayStr = "Today";
    } else if (
      resetDate >= tomorrow &&
      resetDate < new Date(tomorrow.getTime() + 24 * 60 * 60 * 1000)
    ) {
      dayStr = "Tomorrow";
    } else {
      dayStr = resetDate.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
    }
    const timeStr = resetDate.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return `${dayStr}, ${timeStr}`;
  } catch {
    return null;
  }
}

function isErrorLikeConnection(conn) {
  const status = String(conn.testStatus || "").toLowerCase();
  if (ERROR_STATUSES.includes(status)) return true;
  if (conn.lastError) return true;
  const code = Number(conn.errorCode);
  return Number.isFinite(code) && code > 0;
}

function connectionErrorClass(conn) {
  if (!isErrorLikeConnection(conn)) return null;
  return normalizeErrorClass(conn);
}

function connectionStatusView(conn) {
  const inactive = conn.isActive === false;
  const status = String(conn.testStatus || "").toLowerCase();
  if (inactive) return { label: "Disabled", variant: "default" };
  if (status === "active") return { label: "Active", variant: "success" };
  if (status === "success") return { label: "Success", variant: "success" };
  if (status === "refresh-invalid") return { label: "Refresh invalid", variant: "warning" };
  if (status === "expired") return { label: "Expired", variant: "error" };
  if (status === "unavailable") return { label: "Unavailable", variant: "error" };
  if (status === "error") return { label: "Error", variant: "error" };
  if (status) return { label: status, variant: "default" };
  return { label: "Unknown", variant: "default" };
}

function quotaTone(remaining, isUnlimited, isCreditBalance) {
  if (isUnlimited) return "success";
  if (isCreditBalance) return "info";
  if (remaining > 70) return "success";
  if (remaining >= 30) return "warning";
  return "error";
}

const TONE_FILL = {
  success: "var(--success)",
  warning: "var(--warning)",
  error: "var(--danger)",
  info: "var(--info)",
};

function chipClass(active) {
  return `inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50 ${
    active
      ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
      : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
  }`;
}

const selectClass =
  "min-h-11 max-w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]";

const iconButtonClass =
  "inline-flex h-11 w-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50";

const bareIconButtonClass =
  "inline-flex h-11 w-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50";

function QuotaRow({ quota, onHideQuota }) {
  const isUnlimited = quota.unlimited === true;
  const isCreditBalance = quota.isCreditBalance === true;
  const remaining = getRemainingPercentage(quota);
  const toneBasis = quota.colorPercentage ?? remaining;
  const tone = quotaTone(toneBasis, isUnlimited, isCreditBalance);
  const fillColor = TONE_FILL[tone] || TONE_FILL.success;
  const used = Number(quota.used) || 0;
  const total = Number(quota.total) || 0;
  const countdown = quota.neverExpires ? "-" : formatResetTime(quota.resetAt);
  const seeDetails = !quota.neverExpires && !quota.resetAt && Boolean(quota.detailUrl);
  const resetDisplay = quota.emptyMessage
    ? quota.emptyMessage
    : quota.neverExpires
      ? "Never expires"
      : seeDetails
        ? "See details"
        : formatResetTimeDisplay(quota.resetAt);
  const recurring = quota.recurring !== false;
  const resetWord = recurring ? "Reset" : "Expires";

  const usageText = isUnlimited
    ? `${used.toLocaleString()} used \u00b7 Unlimited`
    : isCreditBalance
      ? `Credit: ${total.toFixed(2)} ${quota.currency || ""}`.trim()
      : `${used.toLocaleString()} / ${
          total > 0 ? total.toLocaleString() : "\u221e"
        }${quota.unit ? ` ${quota.unit}` : ""}`;

  return (
    <div className="quota-row flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] py-3 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-sm font-semibold text-[var(--text)]">
          {quota.name}
        </span>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {isUnlimited ? (
            <Badge variant="success" size="sm" dot>
              Unlimited
            </Badge>
          ) : isCreditBalance ? (
            <Badge variant="info" size="sm">
              Credit balance
            </Badge>
          ) : (
            <Badge
              variant={tone === "error" ? "error" : tone}
              size="sm"
            >
              {remaining}%
            </Badge>
          )}
          {onHideQuota ? (
            <button
              type="button"
              onClick={() => onHideQuota(quota)}
              className={bareIconButtonClass}
              title="Hide this quota row"
              aria-label={`Hide quota ${quota.name}`}
            >
              <Icon name="visibility_off" size={16} />
            </button>
          ) : null}
        </div>
      </div>

      {!isUnlimited && !isCreditBalance ? (
        <div
          className="quota-progress h-2 w-full overflow-hidden rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)]"
          role="progressbar"
          aria-label={`${quota.name} quota remaining`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.max(0, Math.min(100, remaining))}
          data-tone={tone}
        >
          <div
            className="quota-progress__fill h-full rounded-[var(--radius-pill)]"
            style={{
              width: `${Math.max(0, Math.min(100, remaining))}%`,
              backgroundColor: fillColor,
            }}
          />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
        <span className="min-w-0 break-words font-mono tabular-nums" title={usageText}>
          {usageText}
        </span>
        <span className="min-w-0 break-words text-end">
          {countdown !== "-" ? (
            <span className="font-medium text-[var(--text)]">
              {resetWord} in {countdown}
            </span>
          ) : quota.emptyMessage ? (
            <span>{quota.emptyMessage}</span>
          ) : seeDetails ? (
            <a
              href={quota.detailUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 font-medium text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
              title={`Open usage details: ${quota.detailUrl}`}
              aria-label={`Open usage details for ${quota.name}`}
            >
              {resetDisplay}
              <Icon name="open_in_new" size={12} />
            </a>
          ) : quota.neverExpires ? (
            <span>Never expires</span>
          ) : resetDisplay ? (
            <span>
              {resetWord} at {resetDisplay}
            </span>
          ) : (
            <span>Reset: N/A</span>
          )}
        </span>
      </div>
    </div>
  );
}

function QuotaAccountCard({
  conn,
  quota,
  isLoading,
  error,
  isCollapsed,
  onToggleCollapse,
  showEmails,
  copied,
  copy,
  autoPingOn,
  autoPingSupported,
  resettingLimit,
  rowBusy,
  codexResetCreditCount,
  isCodex,
  onRefresh,
  onEdit,
  onDelete,
  onToggleActive,
  onToggleAutoPing,
  onUseResetCredit,
  onViewResetCredits,
  onHideQuota,
  onShowQuota,
  quotaVisibility,
  quotaSortMode,
}) {
  const displayAccountText = (text) => (showEmails ? text : maskEmail(text));
  const label = getConnectionLabel(conn);
  const secondary = getConnectionSecondaryLabel(conn);
  const status = connectionStatusView(conn);
  const errorClass = conn.lastError ? normalizeErrorClass(conn) : null;
  const isInactive = conn.isActive === false;
  const rawQuotas = quota?.quotas || [];
  const visibleQuotas = filterQuotasByVisibility(conn.provider, rawQuotas, quotaVisibility);
  const hiddenQuotaRows = getHiddenQuotaRows(conn.provider, rawQuotas, quotaVisibility);
  const noQuotaRows = visibleQuotas.filter((row) => row.total === 0 && row.unlimited !== true);
  const reportedQuotas = visibleQuotas.filter(
    (row) => row.total !== 0 || row.unlimited === true,
  );
  const hasNoQuotas = reportedQuotas.length === 0;
  const isDepleted =
    rawQuotas.length > 0 &&
    rawQuotas.every((q) => {
      if (!q.total || q.total <= 0) return false;
      return calculatePercentage(q.used, q.total) <= DEPLETED_QUOTA_THRESHOLD;
    });
  const profileArn = conn.providerSpecificData?.profileArn;

  return (
    <article
      className={`quota-card flex min-w-0 flex-col bg-[var(--surface)] ${
        isInactive ? "opacity-80" : ""
      }`}
      aria-labelledby={`quota-account-${conn.id}`}
    >
      <header className="flex min-w-0 flex-col gap-3 p-4">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-compact)] border border-[var(--border-subtle)] bg-[var(--surface)]">
              <ProviderIcon
                src={`/providers/${conn.provider}.png`}
                alt={conn.provider}
                size={28}
                className="object-contain"
                fallbackText={conn.provider?.slice(0, 2).toUpperCase() || "PR"}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h3
                id={`quota-account-${conn.id}`}
                className="m-0 break-words text-sm font-semibold text-[var(--text)] [overflow-wrap:anywhere]"
                title={displayAccountText(label) || "Not recorded"}
              >
                {displayAccountText(label) || "Not recorded"}
              </h3>
              {secondary ? (
                <p
                  className="m-0 mt-0.5 break-words text-xs text-[var(--text-muted)] [overflow-wrap:anywhere]"
                  title={displayAccountText(secondary)}
                >
                  {displayAccountText(secondary)}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge variant={status.variant} size="sm" dot>
                  {status.label}
                </Badge>
                {errorClass ? (
                  <Badge
                    variant={ERROR_CLASS_TONES[errorClass] || "default"}
                    size="sm"
                    title={`${errorClassLabel(errorClass)}: ${conn.lastError || ""}`}
                  >
                    {errorClassLabel(errorClass)}
                  </Badge>
                ) : null}
                {conn.provider === "kiro" ? (
                  <>
                    <Badge variant="default" size="sm">
                      {kiroMethodLabel(conn)}
                    </Badge>
                    {kiroRegion(conn) ? (
                      <Badge variant="info" size="sm">
                        {kiroRegion(conn)}
                      </Badge>
                    ) : null}
                    {profileArn ? (
                      <button
                        type="button"
                        onClick={() => copy(profileArn, conn.id)}
                        title={profileArn}
                        className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-2 text-micro text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <Icon name={copied === conn.id ? "check" : "content_copy"} size={12} />
                        <code className="min-w-0 truncate font-mono">{profileArn}</code>
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
              {conn.lastError ? (
                <p className="m-0 mt-2 break-words text-xs text-[var(--danger)] [overflow-wrap:anywhere]">
                  {conn.lastError}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            aria-label={isCollapsed ? "Expand quota details" : "Collapse quota details"}
            aria-expanded={!isCollapsed}
            aria-controls={`quota-body-${conn.id}`}
            onClick={onToggleCollapse}
            className={iconButtonClass}
          >
            <Icon name={isCollapsed ? "expand_more" : "expand_less"} size={18} />
          </button>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1 border-t border-[var(--border-subtle)] pt-3">
          {isCodex ? (
            <>
              <Tooltip
                text={
                  codexResetCreditCount > 0
                    ? `Use one Codex reset credit. Available: ${codexResetCreditCount}`
                    : "No Codex reset credits available"
                }
              >
                <button
                  type="button"
                  onClick={onUseResetCredit}
                  disabled={codexResetCreditCount <= 0 || isLoading || rowBusy}
                  aria-label={
                    codexResetCreditCount > 0
                      ? `Use one Codex reset credit. ${codexResetCreditCount} available.`
                      : "No Codex reset credits available"
                  }
                  className={`${iconButtonClass} gap-1 px-2 tabular-nums`}
                >
                  <Icon
                    name={resettingLimit ? "progress_activity" : "restart_alt"}
                    size={15}
                    className={resettingLimit ? "motion-safe:animate-spin" : ""}
                  />
                  <span className="text-[11px] font-medium">{codexResetCreditCount}</span>
                </button>
              </Tooltip>
              <Tooltip text="View Codex reset credit expiry">
                <button
                  type="button"
                  onClick={onViewResetCredits}
                  disabled={isLoading || rowBusy}
                  aria-label="View Codex reset credit expiry"
                  className={iconButtonClass}
                >
                  <Icon name="schedule" size={17} />
                </button>
              </Tooltip>
            </>
          ) : null}
          {autoPingSupported ? (
            <Tooltip text={AUTO_PING_TOOLTIPS[conn.provider]}>
              <button
                type="button"
                onClick={onToggleAutoPing}
                aria-label="Toggle auto-ping"
                aria-pressed={autoPingOn}
                className={`${iconButtonClass} ${
                  autoPingOn ? "border-[var(--accent)] text-[var(--accent)]" : ""
                }`}
              >
                <Icon name="bolt" size={18} />
              </button>
            </Tooltip>
          ) : null}
          <Tooltip text="Refresh quota">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading || rowBusy}
              aria-label="Refresh quota"
              className={iconButtonClass}
            >
              <Icon
                name="refresh"
                size={18}
                className={isLoading ? "motion-safe:animate-spin" : ""}
              />
            </button>
          </Tooltip>
          <Tooltip text="Edit connection">
            <button
              type="button"
              onClick={onEdit}
              disabled={rowBusy}
              aria-label="Edit connection"
              className={iconButtonClass}
            >
              <Icon name="edit" size={18} />
            </button>
          </Tooltip>
          <Tooltip text="Delete connection">
            <button
              type="button"
              onClick={onDelete}
              disabled={rowBusy}
              aria-label="Delete connection"
              className={`${iconButtonClass} border-[var(--danger)] text-[var(--danger)] hover:bg-[var(--danger-wash)]`}
            >
              <Icon name="delete" size={18} />
            </button>
          </Tooltip>
          <div className="ms-auto inline-flex min-h-11 items-center">
            <Toggle
              size="sm"
              ariaLabel={`${conn.isActive ?? true ? "Disable" : "Enable"} ${
                label || "connection"
              }`}
              title={conn.isActive ?? true ? "Disable connection" : "Enable connection"}
              checked={conn.isActive ?? true}
              disabled={rowBusy}
              onChange={onToggleActive}
            />
          </div>
        </div>
      </header>

      <div id={`quota-body-${conn.id}`} hidden={isCollapsed} className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] p-4">
        {isLoading ? (
          <div
            className="flex min-h-11 items-center gap-2 text-xs text-[var(--text-muted)]"
            role="status"
          >
            <Icon name="progress_activity" size={16} className="motion-safe:animate-spin" />
            Loading quota
          </div>
        ) : error ? (
          <div
            className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--text)]"
            role="alert"
          >
            <Icon name="error" size={16} className="shrink-0 text-[var(--danger)]" />
            <p className="m-0 min-w-0 flex-1 break-words" title={error}>
              {error}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              disabled={isLoading || rowBusy}
            >
              Retry
            </Button>
          </div>
        ) : quota?.message && hasNoQuotas ? (
          <p className="m-0 break-words text-xs text-[var(--text-muted)]">{quota.message}</p>
        ) : hasNoQuotas ? (
          <p className="m-0 text-xs text-[var(--text-muted)]">
            No quota reported by this provider
          </p>
        ) : (
          <>
            {isDepleted ? (
              <div
                className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs font-medium text-[var(--text)]"
                role="status"
              >
                Quota depleted. Resets at the time shown below.
              </div>
            ) : null}
            {noQuotaRows.map((row) => (
              <p
                key={getQuotaVisibilityKey(row) || row.name}
                className="m-0 break-words text-xs text-[var(--text-muted)]"
              >
                {row.name}: No quota reported by this provider
              </p>
            ))}
            <div className="flex flex-col gap-0">
              {reportedQuotas.map((row, index) => (
                <QuotaRow
                  key={`${getQuotaVisibilityKey(row) || row.name}-${index}`}
                  quota={row}
                  onHideQuota={(quotaRow) => onHideQuota(conn.provider, quotaRow)}
                />
              ))}
            </div>
            {isCodex && quotaSortMode !== "default" ? (
              <p className="m-0 text-micro text-[var(--text-muted)]">
                Sorted by account remaining
              </p>
            ) : null}
          </>
        )}

        {quota?.message && !hasNoQuotas && !error && !isLoading ? (
          <p className="m-0 break-words text-micro leading-relaxed text-[var(--text-muted)]">
            {quota.message}
          </p>
        ) : null}

        {hiddenQuotaRows.length > 0 ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3 text-micro text-[var(--text-muted)]">
            <Icon name="visibility_off" size={14} className="shrink-0" />
            <span className="shrink-0">Hidden:</span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {hiddenQuotaRows.map((quotaRow) => (
                <button
                  key={getQuotaVisibilityKey(quotaRow)}
                  type="button"
                  onClick={() => onShowQuota(conn.provider, quotaRow)}
                  className="inline-flex min-h-11 items-center rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-micro text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                  title="Show this quota row"
                >
                  {quotaRow.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}

export default function QuotaPage() {
  const { copied, copy } = useCopyToClipboard();
  const [connections, setConnections] = useState([]);
  const [quotaData, setQuotaData] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [autoPingMaps, setAutoPingMaps] = useState({ claude: {}, codex: {} });
  const [lastUpdated, setLastUpdated] = useState(null);
  const [hasHydratedAutoRefresh, setHasHydratedAutoRefresh] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [connectionsLoading, setConnectionsLoading] = useState(true);
  const [connectionsError, setConnectionsError] = useState("");
  const [showEmails, setShowEmails] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [resettingLimitId, setResettingLimitId] = useState(null);
  const [resetConfirmState, setResetConfirmState] = useState(null);
  const [resetCreditsState, setResetCreditsState] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState(null);
  const [proxyPools, setProxyPools] = useState([]);
  const [providerFilter, setProviderFilter] = useState("all");
  const [providerOptions, setProviderOptions] = useState([]);
  const [accountFilter, setAccountFilter] = useState("all");
  const [quotaSortMode, setQuotaSortMode] = useState("default");
  const [quotaVisibility, setQuotaVisibility] = useState({});
  const [expiringFirst, setExpiringFirst] = useState(false);
  const [collapsedAccounts, setCollapsedAccounts] = useState({});
  const [bulkToggling, setBulkToggling] = useState(false);
  const [errorClassFilter, setErrorClassFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [customPageSizeInput, setCustomPageSizeInput] = useState("20");
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [totals, setTotals] = useState({
    eligibleConnections: 0,
    providerFilteredConnections: 0,
  });

  const intervalRef = useRef(null);
  const countdownRef = useRef(null);
  const tickCountRef = useRef(0);

  const fetchConnections = useCallback(
    async (targetPage = page) => {
      try {
        const data = await fetchConnectionsPage({
          targetPage,
          pageSize,
          accountFilter,
          providerFilter,
          expiringFirst,
        });
        const connectionList = data.connections || [];
        const nextPagination = getSafePagination(data.pagination, pageSize);
        const nextTotals = getSafeTotals(data.totals, connectionList.length);

        setConnections(connectionList);
        setProviderOptions(getProviderOptions(data.providerOptions));
        setPagination(nextPagination);
        setTotals(nextTotals);
        setPage(getPaginationPageValue(data.pagination, targetPage));
        setConnectionsError("");
        return connectionList;
      } catch (error) {
        console.error("Error fetching connections:", error);
        setConnectionsError(
          `Could not load connected providers: ${error.message}.`,
        );
        setConnections([]);
        setProviderOptions([]);
        setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
        setTotals({ eligibleConnections: 0, providerFilteredConnections: 0 });
        return [];
      }
    },
    [accountFilter, expiringFirst, page, pageSize, providerFilter],
  );

  const retryConnections = useCallback(async () => {
    setConnectionsLoading(true);
    await fetchConnections();
    setConnectionsLoading(false);
  }, [fetchConnections]);

  const fetchQuota = useCallback(async (connectionId, provider, { force = false } = {}) => {
    setLoading((prev) => ({ ...prev, [connectionId]: true }));
    setErrors((prev) => ({ ...prev, [connectionId]: null }));
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), QUOTA_FETCH_TIMEOUT_MS);

    try {
      const url = `/api/usage/${connectionId}${force ? "?force=1" : ""}`;
      const response = await fetch(url, { signal: controller.signal });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMsg = errorData.error || response.statusText;

        if (response.status === 404) {
          return;
        }

        if (response.status === 401) {
          const quotaEntry = {
            quotas: [],
            message: errorMsg,
          };
          setQuotaData((prev) => ({
            ...prev,
            [connectionId]: quotaEntry,
          }));
          setQuotaCache(connectionId, quotaEntry);
          return;
        }

        throw new Error(`HTTP ${response.status}: ${errorMsg}`);
      }

      const data = await response.json();
      const parsedQuotas = parseQuotaData(provider, data);

      const quotaEntry = {
        quotas: parsedQuotas,
        plan: data.plan || null,
        message: data.message || null,
        raw: data,
      };

      setQuotaData((prev) => ({
        ...prev,
        [connectionId]: quotaEntry,
      }));
      setQuotaCache(connectionId, quotaEntry);
    } catch (error) {
      console.error(
        `Error fetching quota for ${provider} (${connectionId}):`,
        error,
      );
      const isTimeout = error?.name === "AbortError";
      setErrors((prev) => ({
        ...prev,
        [connectionId]: isTimeout
          ? `Quota request timed out after ${QUOTA_FETCH_TIMEOUT_MS / 1000}s`
          : error.message || "Failed to fetch quota",
      }));
    } finally {
      clearTimeout(timeoutId);
      setLoading((prev) => ({ ...prev, [connectionId]: false }));
    }
  }, []);

  const refreshProvider = useCallback(
    async (connectionId, provider) => {
      await fetchQuota(connectionId, provider, { force: true });
      setLastUpdated(new Date());
    },
    [fetchQuota],
  );

  const handleResetCodexLimit = useCallback(
    async (connectionId, provider) => {
      if (provider !== "codex" || resettingLimitId) return;

      setResettingLimitId(connectionId);
      setErrors((prev) => ({ ...prev, [connectionId]: null }));

      try {
        const response = await fetch(`/api/usage/${connectionId}/codex-reset-credits`, {
          method: "POST",
        });
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            result.message || result.error || result.code || "Failed to reset Codex limit",
          );
        }

        await fetchQuota(connectionId, provider);
        setLastUpdated(new Date());
      } catch (error) {
        setErrors((prev) => ({
          ...prev,
          [connectionId]: error.message || "Failed to reset Codex limit",
        }));
      } finally {
        setResettingLimitId(null);
      }
    },
    [fetchQuota, resettingLimitId],
  );

  const handleViewCodexResetCredits = useCallback(async (connection) => {
    setResetCreditsState({ connection, loading: true, error: null, data: null });
    try {
      const response = await fetch(`/api/usage/${connection.id}/codex-reset-credits`, {
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result.error || result.message || "Failed to load Codex reset credits",
        );
      }
      const credits = Array.isArray(result.credits) ? [...result.credits] : [];
      credits.sort((a, b) => {
        const aTime = a.expiresAt
          ? new Date(a.expiresAt).getTime()
          : Number.POSITIVE_INFINITY;
        const bTime = b.expiresAt
          ? new Date(b.expiresAt).getTime()
          : Number.POSITIVE_INFINITY;
        return aTime - bTime;
      });
      setResetCreditsState({
        connection,
        loading: false,
        error: null,
        data: { ...result, credits },
      });
    } catch (error) {
      setResetCreditsState({
        connection,
        loading: false,
        error: error.message || "Failed to load Codex reset credits",
        data: null,
      });
    }
  }, []);

  const handleDeleteConnection = useCallback(
    async (id) => {
      if (!confirm("Delete this connection?")) return;
      setDeletingId(id);
      try {
        const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
        if (res.ok) {
          setQuotaData((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setLoading((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setErrors((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });

          if (typeof window !== "undefined") {
            try {
              const cache = getQuotaCache();
              if (cache[id]) {
                delete cache[id];
                window.localStorage.setItem(QUOTA_CACHE_KEY, JSON.stringify(cache));
              }
            } catch (e) {
              console.error("Error deleting cache entry:", e);
            }
          }

          await reconcileConnectionsPage(fetchConnections, page);
        }
      } catch (error) {
        console.error("Error deleting connection:", error);
      } finally {
        setDeletingId(null);
      }
    },
    [fetchConnections, page],
  );

  const handleToggleConnectionActive = useCallback(
    async (id, isActive) => {
      setTogglingId(id);
      try {
        const res = await fetch(`/api/providers/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive }),
        });
        if (res.ok) {
          await reconcileConnectionsPage(fetchConnections, page);
        }
      } catch (error) {
        console.error("Error updating connection status:", error);
      } finally {
        setTogglingId(null);
      }
    },
    [fetchConnections, page],
  );

  const handleUpdateConnection = useCallback(
    async (formData) => {
      if (!selectedConnection?.id) return;
      const connectionId = selectedConnection.id;
      const provider = selectedConnection.provider;
      try {
        const res = await fetch(`/api/providers/${connectionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        if (res.ok) {
          await fetchConnections();
          setShowEditModal(false);
          setSelectedConnection(null);
          if (USAGE_SUPPORTED_PROVIDERS.includes(provider)) {
            await fetchQuota(connectionId, provider);
          }
        }
      } catch (error) {
        console.error("Error saving connection:", error);
      }
    },
    [selectedConnection, fetchConnections, fetchQuota],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/proxy-pools?isActive=true", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.proxyPools) {
          setProxyPools(data.proxyPools);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshAll = useCallback(
    async (force = false) => {
      if (refreshingAll) return;

      setRefreshingAll(true);
      setCountdown(60);

      const tick = (tickCountRef.current += 1);
      const claudeEvery = Math.round(CLAUDE_REFRESH_INTERVAL_MS / REFRESH_INTERVAL_MS);
      const shouldFetch = (conn) =>
        force || conn.provider !== "claude" || tick % claudeEvery === 0;

      try {
        const visibleConnections = await fetchConnections(page);

        setLoading(buildLoadingState(visibleConnections));
        setErrors((prev) => filterQuotaStateByConnections(prev, visibleConnections));
        setQuotaData((prev) => filterQuotaStateByConnections(prev, visibleConnections));

        await Promise.all(
          visibleConnections
            .filter(shouldFetch)
            .map((conn) => fetchQuota(conn.id, conn.provider)),
        );

        setLastUpdated(new Date());
      } catch (error) {
        console.error("Error refreshing all providers:", error);
      } finally {
        setRefreshingAll(false);
      }
    },
    [refreshingAll, fetchConnections, fetchQuota, page],
  );

  useEffect(() => {
    const initializeData = async () => {
      setConnectionsLoading(true);
      const visibleConnections = await fetchConnections(page);
      setConnectionsLoading(false);

      setLoading(buildLoadingState(visibleConnections));
      setErrors((prev) => filterQuotaStateByConnections(prev, visibleConnections));
      setQuotaData((prev) => filterQuotaStateByConnections(prev, visibleConnections));

      await Promise.all(
        visibleConnections.map((conn) => fetchQuota(conn.id, conn.provider)),
      );
      setLastUpdated(new Date());
    };

    initializeData();
  }, [fetchConnections, fetchQuota, page]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
    setAutoRefresh(stored === null ? true : stored === "true");
    setHasHydratedAutoRefresh(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !hasHydratedAutoRefresh) return;
    window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(autoRefresh));
  }, [autoRefresh, hasHydratedAutoRefresh]);

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((s) => {
        setAutoPingMaps({
          claude: s?.claudeAutoPing?.connections || {},
          codex: s?.codexAutoPing?.connections || {},
        });
        setQuotaVisibility(s?.quotaVisibility || {});
      })
      .catch(() => {});
  }, []);

  const toggleAutoPing = useCallback(
    async (connectionId, provider, on) => {
      const settingsKey = AUTO_PING_SETTINGS_KEYS[provider];
      if (!settingsKey) return;

      const previous = autoPingMaps;
      const nextProviderMap = { ...(autoPingMaps[provider] || {}), [connectionId]: on };
      const nextMaps = { ...autoPingMaps, [provider]: nextProviderMap };
      setAutoPingMaps(nextMaps);
      try {
        const r = await fetch("/api/settings", { cache: "no-store" });
        const s = r.ok ? await r.json() : {};
        const cfg = { ...(s[settingsKey] || {}), connections: nextProviderMap };
        await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [settingsKey]: cfg }),
        });
      } catch {
        setAutoPingMaps(previous);
      }
    },
    [autoPingMaps],
  );

  const updateQuotaVisibility = useCallback(async (nextVisibility, previousVisibility) => {
    setQuotaVisibility(nextVisibility);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotaVisibility: nextVisibility }),
      });
      if (!response.ok) throw new Error("Failed to update quota visibility");
    } catch (error) {
      console.error("Error updating quota visibility:", error);
      setQuotaVisibility(previousVisibility);
    }
  }, []);

  const handleHideQuota = useCallback(
    (provider, quota) => {
      const key = getQuotaVisibilityKey(quota);
      if (!provider || !key) return;

      const previous = quotaVisibility;
      const providerVisibility = previous[provider] || {};
      const hidden = new Set(providerVisibility.hidden || []);
      hidden.add(key);
      if (provider === "antigravity") {
        if (key === "gemini") {
          for (const k of hidden) {
            if (k.startsWith("gemini-") && !k.includes("image")) hidden.delete(k);
          }
        } else if (key === "claude") {
          for (const k of hidden) {
            if (k.startsWith("claude-")) hidden.delete(k);
          }
        }
      }
      const next = {
        ...previous,
        [provider]: {
          ...providerVisibility,
          hidden: [...hidden],
        },
      };
      updateQuotaVisibility(next, previous);
    },
    [quotaVisibility, updateQuotaVisibility],
  );

  const handleShowQuota = useCallback(
    (provider, quota) => {
      const key = getQuotaVisibilityKey(quota);
      if (!provider || !key) return;

      const previous = quotaVisibility;
      const providerVisibility = previous[provider] || {};
      const hidden = new Set(providerVisibility.hidden || []);
      hidden.delete(key);
      if (provider === "antigravity") {
        if (key === "gemini") {
          for (const k of hidden) {
            if (k.startsWith("gemini-") && !k.includes("image")) hidden.delete(k);
          }
        } else if (key === "claude") {
          for (const k of hidden) {
            if (k.startsWith("claude-")) hidden.delete(k);
          }
        }
      }
      const next = {
        ...previous,
        [provider]: {
          ...providerVisibility,
          hidden: [...hidden],
        },
      };
      updateQuotaVisibility(next, previous);
    },
    [quotaVisibility, updateQuotaVisibility],
  );

  useEffect(() => {
    if (!hasHydratedAutoRefresh || !autoRefresh) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
      return;
    }

    intervalRef.current = setInterval(() => {
      refreshAll();
    }, REFRESH_INTERVAL_MS);

    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) return 60;
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [autoRefresh, refreshAll, hasHydratedAutoRefresh]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        if (countdownRef.current) {
          clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
      } else if (autoRefresh && hasHydratedAutoRefresh) {
        intervalRef.current = setInterval(() => refreshAll(), REFRESH_INTERVAL_MS);
        countdownRef.current = setInterval(() => {
          setCountdown((prev) => (prev <= 1 ? 60 : prev - 1));
        }, 1000);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [autoRefresh, refreshAll, hasHydratedAutoRefresh]);

  const sortedConnections = useMemo(
    () =>
      sortVisibleConnections(
        connections,
        quotaData,
        expiringFirst,
        providerFilter,
        quotaSortMode,
      ),
    [connections, quotaData, expiringFirst, providerFilter, quotaSortMode],
  );

  const errorClassCounts = useMemo(() => {
    const counts = {};
    for (const cls of ERROR_CLASSES) counts[cls] = 0;
    for (const conn of connections) {
      const cls = connectionErrorClass(conn);
      if (cls) counts[cls] = (counts[cls] || 0) + 1;
    }
    return counts;
  }, [connections]);

  const filteredConnections = useMemo(() => {
    if (errorClassFilter === "all") return sortedConnections;
    return sortedConnections.filter((conn) => connectionErrorClass(conn) === errorClassFilter);
  }, [sortedConnections, errorClassFilter]);

  const providerGroups = useMemo(() => {
    const map = new Map();
    for (const conn of filteredConnections) {
      const key = conn.provider || "unknown";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(conn);
    }
    return [...map.entries()].map(([provider, items]) => ({
      provider,
      connections: items,
    }));
  }, [filteredConnections]);

  const isConnectionDepleted = (conn) => {
    const quotas = quotaData[conn.id]?.quotas;
    if (!quotas?.length) return false;
    return quotas.some((q) => {
      if (!q.total || q.total <= 0) return false;
      return calculatePercentage(q.used, q.total) <= DEPLETED_QUOTA_THRESHOLD;
    });
  };

  const bulkSetActive = useCallback(
    async (targetIds, isActive) => {
      if (!targetIds.length || bulkToggling) return;
      setBulkToggling(true);
      try {
        await Promise.all(
          targetIds.map((id) =>
            fetch(`/api/providers/${id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ isActive }),
            }),
          ),
        );
        await reconcileConnectionsPage(fetchConnections, page);
      } catch (error) {
        console.error("Error bulk toggling connections:", error);
      } finally {
        setBulkToggling(false);
      }
    },
    [bulkToggling, fetchConnections, page],
  );

  const handleDisableDepleted = () => {
    const ids = filteredConnections
      .filter((c) => (c.isActive ?? true) && isConnectionDepleted(c))
      .map((c) => c.id);
    bulkSetActive(ids, false);
  };

  const handleEnableAvailable = () => {
    const ids = filteredConnections
      .filter((c) => !(c.isActive ?? true) && !isConnectionDepleted(c))
      .map((c) => c.id);
    bulkSetActive(ids, true);
  };

  const hasEligibleConnections = totals.eligibleConnections > 0;
  const hasServerVisibleConnections = sortedConnections.length > 0;
  const hasVisibleConnections = filteredConnections.length > 0;
  const emptyState = getConnectionsEmptyMessage(totals, providerFilter, accountFilter);
  const connectionsPageSummary = getConnectionsPaginationSummary(pagination);
  const isCustomPageSize = !ACCOUNT_PAGE_SIZE_OPTIONS.includes(pageSize);
  const hasActiveFilters =
    providerFilter !== "all" || accountFilter !== "all" || errorClassFilter !== "all";
  const visibleErrorClassChips = ERROR_CLASSES.map((cls) => ({
    id: cls,
    label: errorClassLabel(cls),
    count: errorClassCounts[cls] || 0,
  })).filter((chip) => chip.count > 0 || errorClassFilter === chip.id);

  const clearAllFilters = () => {
    setProviderFilter("all");
    setAccountFilter("all");
    setErrorClassFilter("all");
    setPage(1);
  };

  const header = (
    <PageHeader
      title="Quota"
      description="Accounts are ordered A-Z. Switch to Expiring-first to sort by next reset."
      actions={
        <p className="m-0 flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--success)]" />
          Account identities are masked by default
        </p>
      }
    />
  );

  if (connectionsLoading) {
    return (
      <div className="w-full space-y-5">
        {header}
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading quota accounts</span>
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  if (connectionsError) {
    return (
      <div className="w-full space-y-5">
        {header}
        <LoadFailedState
          title="Could not load quota accounts"
          message="The account list request failed. Check the gateway, then try again."
          onRetry={retryConnections}
          retrying={connectionsLoading}
        />
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      {header}

      {!hasEligibleConnections ? (
        <section
          className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-12 text-center shadow-[var(--shadow-panel)]"
          aria-labelledby="quota-empty-title"
        >
          <div className="mx-auto flex size-12 items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
            <Icon name="cloud_off" size={24} />
          </div>
          <h2
            id="quota-empty-title"
            className="m-0 mt-4 text-lg font-semibold text-[var(--text)]"
          >
            No providers connected
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
            Connect a provider with OAuth to track quota limits and usage.
          </p>
          <Link
            href="/dashboard/providers"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-transparent bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Connect a provider
          </Link>
        </section>
      ) : (
        <>
          <section
            className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
            aria-label="Quota filters and actions"
          >
            <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--text)]">Filters and actions</h2>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">{connectionsPageSummary}</p>
              </div>
              <span className="text-micro text-[var(--text-muted)]">
                {lastUpdated
                  ? `Last refresh ${lastUpdated.toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit",
                      second: "2-digit",
                    })}`
                  : "Not refreshed yet"}
              </span>
            </header>

            <div className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={providerFilter}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    if (shouldResetPage(providerFilter, nextValue)) setPage(1);
                    setProviderFilter(nextValue);
                  }}
                  className={`${selectClass} w-full sm:w-auto sm:max-w-64`}
                  aria-label="Filter quota providers"
                  title="Filter quota providers"
                >
                  <option value="all">All providers</option>
                  {providerOptions.map((provider) => (
                    <option key={provider} value={provider}>
                      {providerDisplayName(provider)}
                    </option>
                  ))}
                </select>

                <select
                  value={accountFilter}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    if (shouldResetPage(accountFilter, nextValue)) setPage(1);
                    setAccountFilter(nextValue);
                  }}
                  className={`${selectClass} w-full sm:w-auto`}
                  aria-label="Filter accounts by status"
                >
                  {ACCOUNT_FILTER_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {providerFilter === "codex" ? (
                  <select
                    value={quotaSortMode}
                    onChange={(event) => setQuotaSortMode(event.target.value)}
                    className={`${selectClass} w-full sm:w-auto`}
                    aria-label="Sort Codex quotas by remaining"
                  >
                    {QUOTA_SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowEmails((v) => !v)}
                  title={showEmails ? "Hide account emails" : "Show account emails"}
                  aria-label={showEmails ? "Hide account emails" : "Show account emails"}
                  aria-pressed={showEmails}
                  className={iconButtonClass}
                >
                  <Icon name={showEmails ? "visibility" : "visibility_off"} size={18} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setExpiringFirst((previous) => !previous);
                  }}
                  aria-pressed={expiringFirst}
                  aria-label={
                    expiringFirst
                      ? "Expiring first: switch to A-Z account order"
                      : "A-Z: switch to expiring account order"
                  }
                  title={
                    expiringFirst
                      ? "Switch to A-Z account order"
                      : "Switch to expiring account order"
                  }
                  className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] ${
                    expiringFirst
                      ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                      : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <Icon name="hourglass_top" size={14} />
                  <span>{expiringFirst ? "Expiring first" : "A-Z"}</span>
                </button>
              </div>

              <div
                className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3"
                role="group"
                aria-label="Filter accounts by error class"
              >
                <span className="text-xs font-medium text-[var(--text-muted)]">Error class</span>
                <button
                  type="button"
                  aria-pressed={errorClassFilter === "all"}
                  onClick={() => setErrorClassFilter("all")}
                  className={chipClass(errorClassFilter === "all")}
                >
                  All
                  <span className="font-mono tabular-nums">{connections.length}</span>
                </button>
                {visibleErrorClassChips.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={errorClassFilter === chip.id}
                    onClick={() => setErrorClassFilter(chip.id)}
                    className={chipClass(errorClassFilter === chip.id)}
                  >
                    {chip.label}
                    <span className="font-mono tabular-nums">{chip.count}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon="block"
                  onClick={handleDisableDepleted}
                  disabled={bulkToggling}
                  title="Disable connections with depleted quota on the current page"
                >
                  Turn off Empty
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon="check_circle"
                  onClick={handleEnableAvailable}
                  disabled={bulkToggling}
                  title="Enable connections that still have quota on the current page"
                >
                  Turn on Available
                </Button>
                <button
                  type="button"
                  onClick={() => setAutoRefresh((prev) => !prev)}
                  aria-pressed={autoRefresh}
                  className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] ${
                    autoRefresh
                      ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                      : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  }`}
                  title={autoRefresh ? "Disable auto-refresh" : "Enable auto-refresh"}
                >
                  <Icon name={autoRefresh ? "toggle_on" : "toggle_off"} size={16} />
                  <span>Auto-refresh</span>
                  {autoRefresh ? (
                    <span className="font-mono text-micro tabular-nums text-[var(--text-muted)]">
                      ({countdown}s)
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => refreshAll(true)}
                  disabled={refreshingAll}
                  className={iconButtonClass}
                  title="Refresh all"
                  aria-label="Refresh all quota accounts"
                >
                  <Icon
                    name="refresh"
                    size={16}
                    className={refreshingAll ? "motion-safe:animate-spin" : ""}
                  />
                </button>
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearAllFilters}
                  >
                    Clear filters
                  </Button>
                ) : null}
              </div>
            </div>
          </section>

          {expiringFirst ? (
            <div
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--accent-pill-bg)] px-3 py-2 text-xs text-[var(--accent)]"
              role="status"
            >
              Expiring-first is active. Ordering is requested from the server before this page is rendered.
            </div>
          ) : null}

          {!hasVisibleConnections ? (
            <section
              className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-12 text-center shadow-[var(--shadow-panel)]"
              aria-labelledby="quota-filtered-empty-title"
            >
              <div className="mx-auto flex size-12 items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <Icon
                  name={errorClassFilter !== "all" ? "filter_alt_off" : emptyState.icon}
                  size={24}
                />
              </div>
              <h2
                id="quota-filtered-empty-title"
                className="m-0 mt-4 text-lg font-semibold text-[var(--text)]"
              >
                {errorClassFilter !== "all"
                  ? "No accounts with this error class"
                  : emptyState.title}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
                {errorClassFilter !== "all"
                  ? `No accounts on this page match ${errorClassLabel(errorClassFilter)}.`
                  : emptyState.description}
              </p>
              {errorClassFilter !== "all" ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setErrorClassFilter("all")}
                >
                  Clear error filter
                </Button>
              ) : hasActiveFilters ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={clearAllFilters}
                >
                  Clear filters
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={retryConnections}
                >
                  Refresh accounts
                </Button>
              )}
            </section>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              {providerGroups.map((group) => {
                const errorCount = group.connections.filter(
                  (conn) => connectionErrorClass(conn),
                ).length;
                const depletedCount = group.connections.filter(isConnectionDepleted).length;
                return (
                  <section
                    key={group.provider}
                    className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
                    aria-label={`${providerDisplayName(group.provider)} accounts`}
                  >
                    <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3">
                      <ProviderIcon
                        src={`/providers/${group.provider}.png`}
                        alt={group.provider}
                        size={24}
                        className="rounded-[var(--radius-compact)] object-contain"
                        fallbackText={
                          group.provider?.slice(0, 2).toUpperCase() || "PR"
                        }
                      />
                      <h2 className="m-0 min-w-0 break-words text-base font-semibold text-[var(--text)]">
                        {providerDisplayName(group.provider)}
                      </h2>
                      <div className="ms-auto flex flex-wrap items-center gap-1.5">
                        <Badge variant="default" size="sm">
                          {group.connections.length}{" "}
                          {group.connections.length === 1 ? "account" : "accounts"}
                        </Badge>
                        {errorCount > 0 ? (
                          <Badge variant="error" size="sm" dot>
                            {errorCount} {errorCount === 1 ? "error" : "errors"}
                          </Badge>
                        ) : null}
                        {depletedCount > 0 ? (
                          <Badge variant="warning" size="sm" dot>
                            {depletedCount} depleted
                          </Badge>
                        ) : null}
                      </div>
                    </header>

                    <div className="grid gap-px bg-[var(--border-subtle)] md:grid-cols-2 xl:grid-cols-3">
                      {group.connections.map((conn) => {
                        const quota = quotaData[conn.id];
                        const isLoading = Boolean(loading[conn.id]);
                        const error = errors[conn.id];
                        const isCollapsed = collapsedAccounts[conn.id] === true;
                        const isCodex = conn.provider === "codex";
                        const resetCreditCount = getCodexResetCreditCount(quota);
                        const isResettingLimit = resettingLimitId === conn.id;
                        const rowBusy =
                          deletingId === conn.id ||
                          togglingId === conn.id ||
                          isResettingLimit;
                        const autoPingSupported =
                          Boolean(AUTO_PING_SETTINGS_KEYS[conn.provider]) &&
                          conn.authType === "oauth";
                        const autoPingOn =
                          autoPingMaps[conn.provider]?.[conn.id] === true;

                        return (
                          <QuotaAccountCard
                            key={conn.id}
                            conn={conn}
                            quota={quota}
                            isLoading={isLoading}
                            error={error}
                            isCollapsed={isCollapsed}
                            onToggleCollapse={() =>
                              setCollapsedAccounts((current) => ({
                                ...current,
                                [conn.id]: !isCollapsed,
                              }))
                            }
                            showEmails={showEmails}
                            copied={copied}
                            copy={copy}
                            autoPingOn={autoPingOn}
                            autoPingSupported={autoPingSupported}
                            resettingLimit={isResettingLimit}
                            rowBusy={rowBusy}
                            codexResetCreditCount={resetCreditCount}
                            isCodex={isCodex}
                            onRefresh={() => refreshProvider(conn.id, conn.provider)}
                            onEdit={() => {
                              setSelectedConnection(conn);
                              setShowEditModal(true);
                            }}
                            onDelete={() => handleDeleteConnection(conn.id)}
                            onToggleActive={(nextActive) =>
                              handleToggleConnectionActive(conn.id, nextActive)
                            }
                            onToggleAutoPing={() =>
                              toggleAutoPing(conn.id, conn.provider, !autoPingOn)
                            }
                            onUseResetCredit={() =>
                              setResetConfirmState({
                                connection: conn,
                                resetCreditCount,
                              })
                            }
                            onViewResetCredits={() => handleViewCodexResetCredits(conn)}
                            onHideQuota={handleHideQuota}
                            onShowQuota={handleShowQuota}
                            quotaVisibility={quotaVisibility}
                            quotaSortMode={quotaSortMode}
                          />
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {hasServerVisibleConnections ? (
            <section
              className="flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[var(--shadow-panel)]"
              aria-label="Quota accounts pagination"
            >
              <span className="text-xs text-[var(--text-muted)]">
                {connectionsPageSummary}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={isCustomPageSize ? "custom" : String(pageSize)}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    if (nextValue === "custom") return;
                    const nextPageSize = Number.parseInt(nextValue, 10);
                    if (Number.isFinite(nextPageSize)) {
                      setPage(1);
                      setPageSize(nextPageSize);
                      setCustomPageSizeInput(String(nextPageSize));
                    }
                  }}
                  className={selectClass}
                  aria-label="Accounts per page"
                >
                  {ACCOUNT_PAGE_SIZE_OPTIONS.map((option) => (
                    <option key={option} value={String(option)}>
                      {option} / page
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
                <input
                  type="number"
                  min="1"
                  max={String(ACCOUNT_PAGE_SIZE_MAX)}
                  inputMode="numeric"
                  value={customPageSizeInput}
                  onChange={(event) => setCustomPageSizeInput(event.target.value)}
                  onBlur={() => {
                    const parsedValue = Number.parseInt(customPageSizeInput, 10);
                    if (!Number.isFinite(parsedValue)) {
                      setCustomPageSizeInput(String(pageSize));
                      return;
                    }
                    const nextPageSize = Math.min(
                      ACCOUNT_PAGE_SIZE_MAX,
                      Math.max(1, parsedValue),
                    );
                    setPage(1);
                    setPageSize(nextPageSize);
                    setCustomPageSizeInput(String(nextPageSize));
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    const parsedValue = Number.parseInt(customPageSizeInput, 10);
                    if (!Number.isFinite(parsedValue)) {
                      setCustomPageSizeInput(String(pageSize));
                      return;
                    }
                    const nextPageSize = Math.min(
                      ACCOUNT_PAGE_SIZE_MAX,
                      Math.max(1, parsedValue),
                    );
                    setPage(1);
                    setPageSize(nextPageSize);
                    setCustomPageSizeInput(String(nextPageSize));
                  }}
                  className={`${selectClass} w-24`}
                  aria-label="Custom accounts per page"
                  placeholder="Custom"
                />
                <span className="text-xs text-[var(--text-muted)]">
                  Page {pagination.page} / {pagination.totalPages}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage(1)}
                  disabled={pagination.page <= 1 || connectionsLoading || refreshingAll}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  First Page
                </button>
                <button
                  type="button"
                  onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
                  disabled={pagination.page <= 1 || connectionsLoading || refreshingAll}
                  className={iconButtonClass}
                  aria-label="Previous accounts page"
                >
                  <Icon name="chevron_left" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPage((currentPage) =>
                      Math.min(pagination.totalPages, currentPage + 1),
                    )
                  }
                  disabled={
                    pagination.page >= pagination.totalPages ||
                    connectionsLoading ||
                    refreshingAll
                  }
                  className={iconButtonClass}
                  aria-label="Next accounts page"
                >
                  <Icon name="chevron_right" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setPage(pagination.totalPages)}
                  disabled={
                    pagination.page >= pagination.totalPages ||
                    connectionsLoading ||
                    refreshingAll
                  }
                  className="inline-flex min-h-11 shrink-0 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Last Page
                </button>
              </div>
            </section>
          ) : null}
        </>
      )}

      <ConfirmModal
        isOpen={Boolean(resetConfirmState)}
        onClose={() => {
          if (!resettingLimitId) setResetConfirmState(null);
        }}
        onConfirm={async () => {
          const connection = resetConfirmState?.connection;
          if (!connection) return;
          await handleResetCodexLimit(connection.id, connection.provider);
          setResetConfirmState(null);
        }}
        title="Reset Codex limit?"
        message={`Use 1 Codex reset credit for ${
          getConnectionLabel(resetConfirmState?.connection || {}) || "this account"
        }. This cannot be undone. Remaining credits: ${
          resetConfirmState?.resetCreditCount ?? 0
        }.`}
        confirmText="Reset limit"
        cancelText="Cancel"
        variant="danger"
        loading={Boolean(resettingLimitId)}
      />

      <Modal
        isOpen={Boolean(resetCreditsState)}
        onClose={() => setResetCreditsState(null)}
        title="Codex reset credit expiry"
        size="lg"
        footer={
          <Button
            type="button"
            variant="secondary"
            onClick={() => setResetCreditsState(null)}
          >
            Close
          </Button>
        }
      >
        {resetCreditsState ? (
          <div className="flex flex-col gap-3">
            <p className="m-0 truncate text-xs text-[var(--text-muted)]">
              {getConnectionLabel(resetCreditsState.connection) || "Codex account"}
            </p>
            {resetCreditsState.loading ? (
              <div
                className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--text-muted)]"
                role="status"
              >
                <Icon
                  name="progress_activity"
                  size={20}
                  className="motion-safe:animate-spin"
                />
                Loading reset credits
              </div>
            ) : resetCreditsState.error ? (
              <div
                className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
                role="alert"
              >
                {resetCreditsState.error}
              </div>
            ) : resetCreditsState.data?.credits?.length ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                  <span>
                    {resetCreditsState.data.credits.length} reset credit
                    {resetCreditsState.data.credits.length === 1 ? "" : "s"}
                  </span>
                  <span>{resetCreditsState.data.availableCount ?? 0} available</span>
                </div>
                <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-[var(--surface-muted)] text-xs uppercase tracking-wide text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Granted at</th>
                        <th className="px-3 py-2 font-medium">Expires at</th>
                        <th className="px-3 py-2 font-medium">Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resetCreditsState.data.credits.map((credit, index) => (
                        <tr
                          key={`${credit.status}-${credit.expiresAt || index}`}
                          className="border-t border-[var(--border-subtle)]"
                        >
                          <td className="px-3 py-2">
                            <Badge variant="primary" size="sm">
                              {credit.status || "unknown"}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {formatCreditDate(credit.grantedAt)}
                          </td>
                          <td className="px-3 py-2 text-[var(--text)]">
                            {formatCreditDate(credit.expiresAt)}
                          </td>
                          <td className="px-3 py-2 font-medium text-[var(--text)]">
                            {formatTimeRemaining(credit.expiresAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-8 text-center text-sm text-[var(--text-muted)]">
                No reset credit details returned for this account.
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <EditConnectionModal
        isOpen={showEditModal}
        connection={selectedConnection}
        proxyPools={proxyPools}
        onSave={handleUpdateConnection}
        onClose={() => {
          setShowEditModal(false);
          setSelectedConnection(null);
        }}
      />
    </div>
  );
}
