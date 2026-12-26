"use client";

import Icon from "@/shared/components/Icon";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

function CallbackStatusCard({ headingId, tone, icon, title, spin = false, children }) {
  return (
    <main className="auth-shell">
      <section className="auth-card auth-card--status w-full max-w-[480px]" aria-labelledby={headingId}>
        <div className={`auth-status-icon auth-status-icon--${tone}`} aria-hidden="true">
          <Icon name={icon} size={28} className={spin ? "auth-status-spin" : undefined} />
        </div>
        <h1 id={headingId} className="page-title text-title font-semibold tracking-[-0.02em]">{title}</h1>
        {children}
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

    let relayed = false;

    // Trusted origins that may receive this callback. The OAuth code/state
    // must only be relayed to the dashboard window we expect to be the opener
    // (same origin) or the Codex helper that listens on a fixed loopback port.
    // Any other origin is treated as hostile (drive-by attacker that opened
    // the popup against the well-known redirect_uri to phish the code).
    const expectedOrigins = [
      window.location.origin, // Same origin (for most providers)
      "http://localhost:1455", // Codex specific port
    ];

    // Method 1: postMessage to opener (popup mode)
    // Send once per expected origin. The browser delivers the message only
    // when the opener's origin matches the targetOrigin we pass. Using "*"
    // here would leak the code/state to any opener (e.g. an attacker page
    // that opened this URL in a popup), so iterate over the allowlist.
    if (window.opener) {
      for (const origin of expectedOrigins) {
        try {
          window.opener.postMessage({ type: "oauth_callback", data: callbackData }, origin);
          relayed = true;
        } catch (e) {
          console.log("postMessage failed:", e);
        }
      }
    }

    // Method 2: BroadcastChannel (same origin tabs)
    try {
      const channel = new BroadcastChannel("oauth_callback");
      channel.postMessage(callbackData);
      channel.close();
      relayed = true;
    } catch (e) {
      console.log("BroadcastChannel failed:", e);
    }

    // Method 3: localStorage event (fallback)
    try {
      localStorage.setItem("oauth_callback", JSON.stringify({ ...callbackData, timestamp: Date.now() }));
      relayed = true;
    } catch (e) {
      console.log("localStorage failed:", e);
    }

    if (!(code || token || error)) {
      setTimeout(() => setStatus("manual"), 0);
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus("success");
    setTimeout(() => {
      window.close();
      setTimeout(() => setStatus("done"), 500);
    }, 1500);
  }, [searchParams]);

  if (status === "processing") {
    return (
      <CallbackStatusCard headingId="callback-title" tone="progress" icon="progress_activity" title="Processing..." spin>
        <p className="auth-status-message" role="status" aria-live="polite">
          Please wait while we complete the authorization.
        </p>
      </CallbackStatusCard>
    );
  }

  if (status === "success" || status === "done") {
    return (
      <CallbackStatusCard headingId="callback-title" tone="success" icon="check_circle" title="Authorization Successful!">
        <p className="auth-status-message" role="status" aria-live="polite">
          {status === "success" ? "This window will close automatically..." : "You can close this tab now."}
        </p>
      </CallbackStatusCard>
    );
  }

  return (
    <CallbackStatusCard headingId="callback-title" tone="manual" icon="info" title="Copy This URL">
      <p className="auth-status-message">
        Please copy the URL from the address bar and paste it in the application.
      </p>
      <div className="code-surface auth-status-url">
        <code>{typeof window !== "undefined" ? window.location.href : ""}</code>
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
      <CallbackStatusCard headingId="callback-loading-title" tone="progress" icon="progress_activity" title="Processing..." spin>
        <p className="auth-status-message" role="status" aria-live="polite">
          Please wait while we complete the authorization.
        </p>
      </CallbackStatusCard>
    }>
      <CallbackContent />
    </Suspense>
  );
}
