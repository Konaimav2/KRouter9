"use client";

import { Check, Copy } from "lucide-react";

export default function EndpointRow({ label, url, copyId, copied, onCopy, status = "Configured", access = "Host", disabled = false, actions }) {
  const healthy = /reachable|connected/i.test(status);
  const neutral = status === "Off" || status === "Configured";
  const pillTone = healthy
    ? "border-[color-mix(in_srgb,var(--success)_32%,transparent)] bg-[var(--success-pill-bg)] text-[var(--success)]"
    : neutral
      ? "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"
      : "border-[color-mix(in_srgb,var(--warning)_32%,transparent)] bg-[var(--warning-pill-bg)] text-[var(--warning)]";
  return (
    <div className="grid min-w-0 gap-2 border-b border-[var(--border)] px-4 py-3 last:border-b-0 md:grid-cols-[7rem_8rem_minmax(0,1fr)_7rem_minmax(9rem,auto)] md:items-center">
      <span className="text-sm font-medium text-[var(--text)]">{label}</span>
      <span className={`inline-flex w-fit items-center rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-xs font-semibold ${pillTone}`}>{status}</span>
      <code className="min-w-0 truncate font-[var(--font-data)] text-[13px] text-[var(--text-muted)]" title={url}>{url}</code>
      <span className="text-xs text-[var(--text-muted)]">{access}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <button type="button" disabled={disabled} onClick={() => onCopy(url, copyId)} className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:text-[var(--text-subtle)] disabled:hover:bg-transparent" aria-label={`Copy ${label} endpoint`}>{copied === copyId ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copied === copyId ? "Copied" : "Copy"}</button>
        {actions}
      </div>
    </div>
  );
}
