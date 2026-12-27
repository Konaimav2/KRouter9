"use client";

import { Badge, CopyButton, cn } from "@/shared/components";

/**
 * One URL row inside an endpoint panel: label + status pill, monospace URL with
 * a Copy button, optional helper line and trailing actions. DESIGN.md 7.3/9.2.
 */
export default function EndpointRow({
  label,
  url,
  configured = Boolean(url),
  status,
  helper,
  actions,
  copyAriaLabel,
}) {
  const pill = typeof status === "string"
    ? { label: status, tone: "neutral" }
    : status;

  return (
    <div className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-[var(--text)]">{label}</span>
          {pill ? (
            <Badge tone={pill.tone || "neutral"} dot>
              {pill.label}
            </Badge>
          ) : null}
        </div>
        <div className="mt-2 flex min-w-0 items-center gap-1">
          <code
            className={cn(
              "data-text min-w-0 flex-1 truncate rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-1.5 text-[13px]",
              configured ? "text-[var(--text)]" : "text-[var(--text-muted)]"
            )}
            title={configured && url ? url : undefined}
          >
            {configured && url ? url : "Not configured"}
          </code>
          {configured && url ? (
            <CopyButton
              value={url}
              iconOnly
              label="Copy URL"
              ariaLabel={copyAriaLabel || `Copy ${label} URL`}
            />
          ) : null}
        </div>
        {helper ? <p className="mt-1.5 text-xs leading-5 text-[var(--text-muted)]">{helper}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
