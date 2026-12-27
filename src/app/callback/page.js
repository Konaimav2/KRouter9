"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Icon from "@/shared/components/Icon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

function CallbackStatusCard({ headingId, tone, label, icon, title, spin = false, actions, children }) {
  return (
    <main className="auth-shell">
      <section className={`status-panel status-panel--${tone}`} aria-labelledby={headingId}>
        <header className="status-panel__head">
          <span className={`status-panel__icon status-panel__icon--${tone}`} aria-hidden="true">
            <Icon name={icon} size={28} className={spin ? "status-panel__spin" : undefined} />
          </span>
          <p className="status-panel__eyebrow data-text">{label}</p>
        </header>
        <h1 id={headingId} className="page-title text-title font-semibold tracking-[-0.02em]">{title}</h1>
        {children}
        {actions ? <div className="status-panel__actions">{actions}</div> : null}
      </section>
    </main>
  );
}

/**
 * OAuth Callback Page Content
 */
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

    const callbackData = {
      code,
      token,
      state,
      error,
      errorDescription,
      fullUrl: window.location.href,
    };

    // Trusted origins that may receive this callback. The OAuth code/state
    // must only be relayed to the dashboard window we expect to be the opener
    // (same origin) or the Codex helper that listens on a fixed loopback port.
    // Any other origin is treated as hostile (drive-by attacker that opened
    // the popup against the well-known redirect_uri to phish the code).
    const expectedOrigins = [
      window.location.origin, // Same origin (for most providers)
      "http://localhost:1455", // Codex specific port
    ];

    // Method 1: postMessage to opener (popup mode).
    // Send once per expected origin; the browser delivers the message only
    // when the opener's origin matches the targetOrigin we pass.
    if (window.opener) {
      for (const origin of expectedOrigins) {
        try {
          window.opener.postMessage({ type: "oauth_callback", data: callbackData }, origin);
        } catch {
          /* opener refused the message */
        }
      }
    }

    // Method 2: BroadcastChannel (same origin tabs)
    try {
      const channel = new BroadcastChannel("oauth_callback");
      channel.postMessage(callbackData);
      channel.close();
    } catch {
      /* BroadcastChannel unavailable */
    }

    // Method 3: localStorage event (fallback)
    try {
      localStorage.setItem("oauth_callback", JSON.stringify({ ...callbackData, timestamp: Date.now() }));
    } catch {
      /* localStorage unavailable */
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
      <CallbackStatusCard
        headingId="callback-title"
        tone="progress"
        label="OAuth callback"
        icon="progress_activity"
        title="Processing authorization"
        spin
      >
        <p className="status-panel__message" role="status" aria-live="polite">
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
        actions={
          <Link href="/dashboard" className="status-panel__link">Open dashboard</Link>
        }
      >
        <p className="status-panel__message" role="status" aria-live="polite">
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
            className="status-panel__copy"
            disabled={!callbackUrl}
          >
            <Icon name={copiedUrl ? "check" : "copy"} size={16} />
            <span className="grid text-center">
              <span className={copiedUrl ? "invisible col-start-1 row-start-1" : "visible col-start-1 row-start-1"}>Copy URL</span>
              <span aria-hidden="true" className={copiedUrl ? "visible col-start-1 row-start-1" : "invisible col-start-1 row-start-1"}>Copied</span>
            </span>
          </button>
          <Link href="/dashboard" className="status-panel__link">Open dashboard</Link>
          <span className="sr-only" aria-live="polite">{copiedUrl ? "Copied to clipboard" : ""}</span>
        </>
      }
    >
      <p className="status-panel__message">
        Copy the URL from the address bar and paste it into the application.
      </p>
      <div className="code-surface status-panel__url">
        <code>{callbackUrl || "Reading the current address..."}</code>
      </div>
    </CallbackStatusCard>
  );
}

/**
 * OAuth Callback Page
 * Receives callback from OAuth providers and sends data back via multiple methods
 */
export default function CallbackPage() {
  return (
    <Suspense fallback={
      <CallbackStatusCard
        headingId="callback-loading-title"
        tone="progress"
        label="OAuth callback"
        icon="progress_activity"
        title="Processing authorization"
        spin
      >
        <p className="status-panel__message" role="status" aria-live="polite">
          Please wait while the authorization completes. Keep this window open.
        </p>
      </CallbackStatusCard>
    }>
      <CallbackContent />
    </Suspense>
  );
}
