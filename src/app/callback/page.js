"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Icon from "@/shared/components/Icon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { cn } from "@/shared/utils/cn";

const TONE_ICON_CLASSES = {
  progress: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
  success: "bg-[var(--success-pill-bg)] text-[var(--success)]",
  manual: "bg-[var(--info-pill-bg)] text-[var(--info)]",
};

function CallbackStatusCard({ headingId, tone, label, icon, title, spin = false, actions, children }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4">
      <section aria-labelledby={headingId} className="panel w-full max-w-[480px] p-6 text-center">
        <div className="flex flex-col items-center gap-2">
          <span aria-hidden="true" className={cn("flex size-12 items-center justify-center rounded-[var(--radius-control)]", TONE_ICON_CLASSES[tone])}>
            <Icon name={icon} size={28} className={spin ? "animate-spin motion-reduce:animate-none" : undefined} />
          </span>
          <p className="data-text m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">{label}</p>
        </div>
        <h1 id={headingId} className="page-title mt-2">{title}</h1>
        {children}
        {actions ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{actions}</div> : null}
      </section>
    </main>
  );
}

/** OAuth callback relay. Preserves the postMessage/BroadcastChannel/localStorage contract exactly. DESIGN.md 9.3. */
function CallbackContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState("processing");
  const [callbackUrl, setCallbackUrl] = useState("");
  const { copied, copy } = useCopyToClipboard(1600);

  useEffect(() => {
    const code = searchParams.get("code");
    const token = searchParams.get("token");
    const state = searchParams.get("state");
    const error = searchParams.get("error");
    const errorDescription = searchParams.get("error_description");

    const callbackData = { code, token, state, error, errorDescription, fullUrl: window.location.href };

    // Trusted origins that may receive this callback. The OAuth code/state
    // must only be relayed to the dashboard window we expect to be the
    // opener (same origin) or the Codex helper listening on a fixed
    // loopback port. Any other origin is a hostile drive-by popup.
    const expectedOrigins = [window.location.origin, "http://localhost:1455"];

    if (window.opener) {
      for (const origin of expectedOrigins) {
        try {
          window.opener.postMessage({ type: "oauth_callback", data: callbackData }, origin);
        } catch {
          // Opener refused the message.
        }
      }
    }

    try {
      const channel = new BroadcastChannel("oauth_callback");
      channel.postMessage(callbackData);
      channel.close();
    } catch {
      // BroadcastChannel unavailable.
    }

    try {
      localStorage.setItem("oauth_callback", JSON.stringify({ ...callbackData, timestamp: Date.now() }));
    } catch {
      // localStorage unavailable.
    }

    if (!(code || token || error)) {
      const manualTimer = setTimeout(() => {
        setCallbackUrl(window.location.href);
        setStatus("manual");
      }, 0);
      return () => clearTimeout(manualTimer);
    }

    const successTimer = setTimeout(() => setStatus("success"), 0);
    const closeTimer = setTimeout(() => {
      window.close();
      setTimeout(() => setStatus("done"), 500);
    }, 1500);
    return () => {
      clearTimeout(successTimer);
      clearTimeout(closeTimer);
    };
  }, [searchParams]);

  const copiedUrl = copied === "callback-url";

  if (status === "processing") {
    return (
      <CallbackStatusCard headingId="callback-title" tone="progress" label="OAuth callback" icon="progress_activity" title="Processing authorization" spin>
        <p role="status" aria-live="polite" className="mt-2 text-sm text-[var(--text-muted)]">
          Please wait while the authorization completes. Keep this window open.
        </p>
      </CallbackStatusCard>
    );
  }

  if (status === "success" || status === "done") {
    return (
      <CallbackStatusCard
        headingId="callback-title"
        tone="success"
        label="OAuth callback"
        icon="check_circle"
        title="Authorization complete"
        actions={<Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">Open dashboard</Link>}
      >
        <p role="status" aria-live="polite" className="mt-2 text-sm text-[var(--text-muted)]">
          {status === "success" ? "This window will close automatically." : "You can close this tab now."}
        </p>
      </CallbackStatusCard>
    );
  }

  return (
    <CallbackStatusCard
      headingId="callback-title"
      tone="manual"
      label="Manual handoff"
      icon="info"
      title="Copy this URL"
      actions={
        <>
          <button
            type="button"
            onClick={() => { copy(callbackUrl, "callback-url").catch(() => {}); }}
            aria-label={copiedUrl ? "Copied callback URL" : "Copy callback URL"}
            disabled={!callbackUrl}
            className="hit-target inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
          >
            <Icon name={copiedUrl ? "check" : "content_copy"} size={16} />
            <span>{copiedUrl ? "Copied" : "Copy URL"}</span>
          </button>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
            Open dashboard
          </Link>
          <span className="sr-only" aria-live="polite">{copiedUrl ? "Copied to clipboard" : ""}</span>
        </>
      }
    >
      <p className="mt-2 text-sm text-[var(--text-muted)]">Copy the URL from the address bar and paste it into the application.</p>
      <div className="code-surface data-text mt-3 overflow-x-auto rounded-[var(--radius-control)] p-3 text-start text-xs">
        <code>{callbackUrl || "Reading the current address..."}</code>
      </div>
    </CallbackStatusCard>
  );
}

export default function CallbackPage() {
  return (
    <Suspense
      fallback={
        <CallbackStatusCard headingId="callback-loading-title" tone="progress" label="OAuth callback" icon="progress_activity" title="Processing authorization" spin>
          <p role="status" aria-live="polite" className="mt-2 text-sm text-[var(--text-muted)]">
            Please wait while the authorization completes. Keep this window open.
          </p>
        </CallbackStatusCard>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}
