"use client";

import Link from "next/link";
import { Icon, LoadFailedState, Skeleton } from "@/shared/components";

/**
 * Security posture notice for the endpoint page. Reads GET /api/settings
 * (requireLogin + hasPassword) and never claims "protected" when the read failed.
 */
export default function SecurityWarning({ settings, loading, error, onRetry, retrying }) {
  if (loading) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">Checking dashboard security settings</span>
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <LoadFailedState
        title="Could not check dashboard security"
        message={`${error} Remote access controls stay locked until this read succeeds.`}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }

  if (!settings) return null;

  const loginOff = settings.requireLogin === false;
  const noPassword = !settings.hasPassword;
  const unsafe = loginOff || noPassword;

  if (unsafe) {
    let detail = "Set a dashboard password before exposing the gateway through a tunnel.";
    if (loginOff && noPassword) {
      detail = "Login is not required and no dashboard password is set. Turn on login and set a password before exposing the gateway through a tunnel.";
    } else if (loginOff) {
      detail = "Require login is off. Turn it on before exposing the gateway through a tunnel.";
    }
    return (
      <div className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] p-3">
        <div className="flex items-start gap-2">
          <Icon name="gpp_maybe" size={20} className="mt-0.5 shrink-0 text-[var(--warning)]" />
          <div className="min-w-0">
            <p className="m-0 text-sm font-semibold text-[var(--text)]">Dashboard access needs protection</p>
            <p className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">{detail}</p>
          </div>
        </div>
        <div>
          <Link
            href="/dashboard/profile"
            className="hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            Open settings
            <Icon name="arrow_forward" size={16} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-start gap-2 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-wash)] p-3">
      <Icon name="verified_user" size={20} className="mt-0.5 shrink-0 text-[var(--success)]" />
      <div className="min-w-0">
        <p className="m-0 text-sm font-semibold text-[var(--text)]">Access checks pass</p>
        <p className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">
          Login is required and a dashboard password is set. Raw key values are only returned through
          a confirmed, rate-limited reveal and hide after 15 seconds.
        </p>
      </div>
    </div>
  );
}
