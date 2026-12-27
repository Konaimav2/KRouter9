"use client";

import PropTypes from "prop-types";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Badge,
  Button,
  Toggle,
  LoadFailedState,
  Loading,
} from "@/shared/components";
import { errorClassLabel } from "@/shared/utils/errorClass";
import {
  normalizeQuotas,
  remainingPercent,
  quotaTone,
  quotaFillVar,
  quotaUsedText,
  resetCountdown,
  formatResetAt,
  providerDisplayName,
  connectionLabel,
  connectionSecondary,
  connectionErrorClass,
} from "../quotaUtils";

const ERROR_TONES = {
  "auth-invalid": "danger",
  "refresh-invalid": "danger",
  ratelimited: "warning",
  network: "info",
  unknown: "neutral",
};

function statusBadgeOf(connection, errorClass) {
  if (errorClass) {
    return (
      <Badge tone={ERROR_TONES[errorClass] || "neutral"} dot>
        {errorClassLabel(errorClass)}
      </Badge>
    );
  }
  if (connection.isActive === false) return <Badge tone="neutral" dot>Disabled</Badge>;
  return <Badge tone="success" dot>Active</Badge>;
}

function QuotaRow({ quota, now }) {
  const remaining = remainingPercent(quota);
  const tone = quotaTone(remaining);
  const showBar = quota.unlimited !== true && remaining !== null && !quota.isCreditBalance;
  const countdown = resetCountdown(quota.resetAt, now);

  let resetLine;
  if (quota.emptyMessage) resetLine = quota.emptyMessage;
  else if (quota.neverExpires) resetLine = "Never expires";
  else if (!quota.resetAt) resetLine = "Reset: Not recorded";
  else if (countdown === "due now") resetLine = "Reset due now";
  else if (countdown) resetLine = `Resets in ${countdown}`;
  else resetLine = `Reset: ${formatResetAt(quota.resetAt)}`;

  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-[var(--text)]">{quota.name}</span>
        <span className="flex items-center gap-2">
          {quota.unlimited === true ? (
            <Badge tone="info" compact>Unlimited</Badge>
          ) : (
            <span className="data-text text-xs text-[var(--text-muted)]">
              {remaining === null ? "N/A" : `${remaining}% remaining`}
            </span>
          )}
        </span>
      </div>
      {showBar ? (
        <div
          role="progressbar"
          aria-label={`${quota.name} quota remaining`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={remaining}
          className="h-2 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--surface-muted)]"
        >
          <div
            className="h-full rounded-[var(--radius-pill)]"
            style={{ width: `${remaining}%`, backgroundColor: quotaFillVar(tone) }}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
        <span>{quotaUsedText(quota)}</span>
        <span title={quota.resetAt ? formatResetAt(quota.resetAt) : undefined}>{resetLine}</span>
      </div>
    </li>
  );
}

QuotaRow.propTypes = {
  quota: PropTypes.object.isRequired,
  now: PropTypes.number.isRequired,
};

export default function QuotaCard({
  connection,
  quotaState,
  now,
  autoPingSupported,
  autoPing,
  autoPingSaving,
  onToggleAutoPing,
  onRefresh,
  onEdit,
  creditsState,
  onLoadCredits,
  onUseResetCredit,
  usingReset,
}) {
  const errorClass = connectionErrorClass(connection);
  const quotas = quotaState?.data ? normalizeQuotas(quotaState.data) : [];
  const message = quotaState?.data?.message || "";
  const secondary = connectionSecondary(connection);
  const isCodex = connection.provider === "codex";

  const quotaFromUsage = quotaState?.data?.resetCredits?.availableCount;
  const availableCount =
    typeof creditsState?.data?.availableCount === "number" ? creditsState.data.availableCount : quotaFromUsage;

  return (
    <Panel className="flex min-w-0 flex-col">
      <PanelHeader
        title={connectionLabel(connection)}
        actions={
          <>
            {statusBadgeOf(connection, errorClass)}
            <Button
              variant="ghost"
              size="sm"
              icon="refresh"
              aria-label={`Refresh quota for ${connectionLabel(connection)}`}
              title="Refresh quota"
              onClick={onRefresh}
              disabled={quotaState?.loading}
            />
            <Button
              variant="ghost"
              size="sm"
              icon="edit"
              aria-label={`Edit ${connectionLabel(connection)}`}
              title="Edit account"
              onClick={onEdit}
            />
          </>
        }
      />
      <PanelBody className="flex min-w-0 flex-col gap-3">
        <p className="m-0 break-words text-xs text-[var(--text-muted)]">
          {providerDisplayName(connection.provider)}
          {secondary ? `, ${secondary}` : ""}
          {connection.authType ? `, ${connection.authType === "oauth" ? "OAuth" : connection.authType === "api_key" || connection.authType === "apiKey" ? "API key" : connection.authType}` : ""}
        </p>

        {connection.lastError ? (
          <p className="m-0 break-words rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
            {connection.lastError}
          </p>
        ) : null}

        {autoPingSupported ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Toggle
              id={`auto-ping-${connection.id}`}
              checked={autoPing}
              onChange={(next) => onToggleAutoPing?.(next)}
              disabled={autoPingSaving}
              label="Auto ping after reset"
            />
            {autoPingSaving ? (
              <span className="text-xs text-[var(--text-muted)]" role="status">Saving...</span>
            ) : null}
            <p className="m-0 w-full text-xs leading-5 text-[var(--text-muted)]">
              Sends a small request when the quota window resets so a new window starts right away.
            </p>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
          {quotaState?.loading && !quotaState?.data ? (
            <Loading label={`Loading quota for ${connectionLabel(connection)}`} rows={2} />
          ) : null}

          {quotaState?.error ? (
            <LoadFailedState
              title="Quota unavailable"
              message={`${quotaState.error}. Retry to refresh this account.`}
              onRetry={onRefresh}
              retrying={quotaState?.loading}
            />
          ) : null}

          {!quotaState?.error && quotaState?.data ? (
            quotas.length > 0 ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {quotas.map((quota) => (
                  <QuotaRow key={quota.name} quota={quota} now={now} />
                ))}
              </ul>
            ) : (
              <p className="m-0 text-sm text-[var(--text-muted)]">
                {message || "No quota limits reported for this connection."}
              </p>
            )
          ) : null}

          {quotaState?.loading && quotaState?.data ? (
            <p className="m-0 text-xs text-[var(--text-muted)]" role="status">
              Refreshing quota...
            </p>
          ) : null}
        </div>

        {isCodex ? (
          <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--text)]">Codex reset credits</span>
              {typeof availableCount === "number" ? (
                <Badge tone={availableCount > 0 ? "accent" : "neutral"}>{availableCount} available</Badge>
              ) : (
                <Badge tone="neutral">Not loaded</Badge>
              )}
            </div>
            {creditsState?.loading ? (
              <p className="m-0 text-xs text-[var(--text-muted)]" role="status">Loading reset credits...</p>
            ) : null}
            {creditsState?.error ? (
              <p role="alert" className="m-0 text-xs text-[var(--danger)]">
                Reset credits could not be loaded: {creditsState.error}.{" "}
                <button
                  type="button"
                  onClick={onLoadCredits}
                  className="hit-target inline-flex min-h-11 items-center font-medium text-[var(--accent)] underline"
                >
                  Retry
                </button>
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon="restart_alt"
                onClick={onLoadCredits}
                disabled={creditsState?.loading}
              >
                {creditsState?.loading ? "Checking..." : "Check reset credits"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="restart_alt"
                onClick={onUseResetCredit}
                disabled={usingReset || availableCount === 0 || typeof availableCount !== "number"}
                title={
                  typeof availableCount === "number" && availableCount > 0
                    ? "Consume one Codex reset credit"
                    : "No Codex reset credits available"
                }
              >
                {usingReset ? "Resetting..." : "Use reset credit"}
              </Button>
            </div>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              {typeof availableCount === "number" && availableCount > 0
                ? "Using a credit resets the active Codex rate limit window immediately."
                : "Reset credits are reported by the Codex usage API when available."}
            </p>
          </div>
        ) : null}
      </PanelBody>
    </Panel>
  );
}

QuotaCard.propTypes = {
  connection: PropTypes.object.isRequired,
  quotaState: PropTypes.object,
  now: PropTypes.number.isRequired,
  autoPingSupported: PropTypes.bool,
  autoPing: PropTypes.bool,
  autoPingSaving: PropTypes.bool,
  onToggleAutoPing: PropTypes.func,
  onRefresh: PropTypes.func,
  onEdit: PropTypes.func,
  creditsState: PropTypes.object,
  onLoadCredits: PropTypes.func,
  onUseResetCredit: PropTypes.func,
  usingReset: PropTypes.bool,
};
