"use client";

import { AlertTriangle } from "lucide-react";

/** Security warning banner with optional contextual action link */
export default function SecurityWarning({ message, action }) {
  return (
    <div className="security-warning flex flex-wrap items-start gap-2 rounded-[var(--radius-control)] border border-[color-mix(in_srgb,var(--warning)_40%,var(--border))] bg-[var(--warning-wash)] px-3 py-2.5">
      <AlertTriangle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm text-[var(--text)]">{message}</p>
      {action && (
        <a
          href={action.href}
          className="inline-flex min-h-11 shrink-0 items-center self-center text-xs font-semibold text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
          onClick={action.href.startsWith("#") ? (e) => {
            e.preventDefault();
            document.getElementById(action.href.slice(1))?.scrollIntoView({ behavior: "smooth" });
          } : undefined}
        >
          {action.label}
        </a>
      )}
    </div>
  );
}
